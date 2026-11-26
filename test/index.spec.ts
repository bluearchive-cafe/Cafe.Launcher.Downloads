import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext, reset, createScheduledController } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index';
import { parseRange } from '../src/http';
import { ADMIN_ASSETS } from '../src/generated/adminAssets';
import schema from '../migrations/0001_init.sql?raw';
import bucketSchema from '../migrations/0002_traffic_bucket.sql?raw';
import { cleanupStatistics } from '../src/statistics';
import { localDateOf, localDayRanges } from '../src/time';
import { synchronize } from '../src/sync';
import { CATALOG_KEY, REPOSITORY, STATUS_KEY, downloadPath, objectKey, parseManifest, readJson, releaseKey, type GitHubRelease, type MirrorRelease } from '../src/releases';

const tag = 'v1.2.3';
const setup = `Cafe.Launcher_${tag}_setup.exe`;
const zip = `Cafe.Launcher_${tag}_win-x64.zip`;
const linux = `Cafe.Launcher_${tag}_linux-x64.tar.gz`;
const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

function bindings(overrides: Partial<Env> = {}): Env {
  return {
    ...env,
    DOWNLOAD_LIMITER: { limit: vi.fn(async () => ({ success: true })) },
    ADMIN_TOKEN: 'test-administrator-token',
    ...overrides,
  };
}

async function call(path: string, init: RequestInit<IncomingRequestCfProperties> = {}, options: Partial<Env> = {}) {
  const runtime = bindings(options);
  const ctx = createExecutionContext();
  const response = await worker.fetch(new IncomingRequest(`https://test.example${path}`, init), runtime, ctx);
  const bytes = await response.arrayBuffer();
  await waitOnExecutionContext(ctx);
  return { response, bytes, text: new TextDecoder().decode(bytes), runtime };
}

async function hash(text: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), value => value.toString(16).padStart(2, '0')).join('');
}

async function fixture() {
  const bodies: Record<string, string> = { [setup]: 'setup-contents', [zip]: 'portable-contents', [linux]: 'linux-contents' };
  let manifest = '';
  for (const [name, body] of Object.entries(bodies)) manifest += `${await hash(body)}  ${name}\n`;
  bodies.SHA256SUMS = manifest;
  const assets = await Promise.all(Object.entries(bodies).map(async ([name, body], index) => ({
    id: index + 1, name, size: new TextEncoder().encode(body).byteLength,
    state: 'uploaded', digest: `sha256:${await hash(body)}`,
    browser_download_url: `https://github.com/${REPOSITORY}/releases/download/${tag}/${name}`,
  })));
  const release: GitHubRelease = { tag_name: tag, draft: false, prerelease: false, published_at: '2026-11-08T10:00:00Z', assets };
  const network = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = String(input);
    if (url === `https://api.github.com/repos/${REPOSITORY}/releases?per_page=20`) return Response.json([release]);
    if (url === 'https://api.cafe-launcher.saibamidori.com/api/v2/launcher/releases') {
      return Response.json([{
        version: release.tag_name.slice(1), releaseDate: release.published_at,
        files: release.assets.map(asset => ({ name: asset.name, url: asset.browser_download_url, size: asset.size, checksum: asset.digest })),
      }]);
    }
    const asset = release.assets.find(asset => asset.browser_download_url === url);
    if (!asset) throw new Error('Unexpected network request');
    return new Response(bodies[asset.name], { headers: { 'Content-Length': String(asset.size) } });
  });
  return { release, bodies, network };
}

async function seed() {
  const sha256 = await hash('0123456789');
  await env.RELEASES.put(objectKey(tag, setup), '0123456789', { sha256, customMetadata: { sha256, assetId: '1' } });
  const release: MirrorRelease = {
    tag, prerelease: false, publishedAt: '2026-11-08T10:00:00Z', mirroredAt: '2026-11-08T11:00:00Z',
    files: [{ name: setup, size: 10, sha256, assetId: 1 }],
  };
  await env.RELEASES.put(releaseKey(tag), JSON.stringify(release));
  await env.RELEASES.put(CATALOG_KEY, JSON.stringify([release]));
  return release;
}

beforeEach(async () => {
  await reset();
  await env.STATS.exec(schema.replace(/\r?\n/g, ' '));
  await env.STATS.exec(bucketSchema.replace(/\r?\n/g, ' '));
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('release synchronization', () => {
  it('copies only a bounded batch, resumes, publishes a complete verified release and skips existing bytes', async () => {
    const { network } = await fixture();
    const first = await synchronize(bindings());
    expect(first.errors).toEqual([]);
    expect(first.uploaded).toBe(2);
    expect(first.pending).toEqual([tag]);
    expect(await env.RELEASES.head(objectKey(tag, setup))).not.toBeNull();
    expect(await env.RELEASES.head(objectKey(tag, zip))).not.toBeNull();
    expect(await env.RELEASES.head(releaseKey(tag))).toBeNull();
    const second = await synchronize(bindings());
    expect(second.errors).toEqual([]);
    expect(second.uploaded).toBe(1);
    expect(second.ready).toEqual([tag]);
    const ready = await readJson<MirrorRelease>(env.RELEASES, releaseKey(tag));
    expect(ready?.files).toHaveLength(4);
    network.mockClear();
    const third = await synchronize(bindings());
    expect(third.uploaded).toBe(0);
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('does not publish or store a corrupted package', async () => {
    const { bodies } = await fixture();
    bodies[setup] = 'bad-package!!!';
    const result = await synchronize(bindings());
    expect(result.errors).toHaveLength(1);
    expect(await env.RELEASES.head(objectKey(tag, setup))).toBeNull();
    expect(await env.RELEASES.head(releaseKey(tag))).toBeNull();
  });

  it('waits for all manifest entries to appear in a release', async () => {
    const { release } = await fixture();
    release.assets = release.assets.filter(asset => asset.name !== zip);
    const result = await synchronize(bindings());
    expect(result.errors[0].message).toContain('incomplete');
    expect((await env.RELEASES.list({ prefix: 'releases/' })).objects).toHaveLength(0);
  });

  it('rejects arbitrary origins before any binary fetch', async () => {
    const { release, network } = await fixture();
    release.assets[0].browser_download_url = 'https://evil.example/package';
    const result = await synchronize(bindings());
    expect(result.errors).toHaveLength(1);
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('rejects manifest hashes that conflict with GitHub asset digests', async () => {
    const { release } = await fixture();
    release.assets[0].digest = `sha256:${'a'.repeat(64)}`;
    const result = await synchronize(bindings());
    expect(result.errors[0].message).toContain('conflicts');
    expect(await env.RELEASES.head(releaseKey(tag))).toBeNull();
  });

  it('refuses to overwrite different bytes under an immutable path', async () => {
    await fixture();
    await env.RELEASES.put(objectKey(tag, setup), 'different');
    const result = await synchronize(bindings());
    expect(result.errors[0].message).toContain('conflicts');
    expect(await (await env.RELEASES.get(objectKey(tag, setup)))?.text()).toBe('different');
  });

  it('reports replaced assets after a tag was pinned', async () => {
    const { release } = await fixture();
    await synchronize(bindings());
    await synchronize(bindings());
    release.assets[0].id = 101;
    expect((await synchronize(bindings())).errors[0].message).toContain('changed');
  });

  it('honors the global sync lease', async () => {
    const network = vi.spyOn(globalThis, 'fetch');
    await env.RELEASES.put('_state/sync-lock', 'other', { customMetadata: { expires: String(Date.now() + 60_000) } });
    expect((await synchronize(bindings())).locked).toBe(true);
    expect(network).not.toHaveBeenCalled();
  });

  it('records upstream failure and releases the lease for a later retry', async () => {
    const { network } = await fixture();
    network.mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }));
    const first = await synchronize(bindings());
    expect(first.errors[0].message).toContain('503');
    expect((await synchronize(bindings())).locked).toBe(false);
  });

  it('releases the lease even if the sync status cannot be written', async () => {
    await fixture();
    const { RELEASES } = env;
    const failingBucket: R2Bucket = {
      head: RELEASES.head.bind(RELEASES), get: RELEASES.get.bind(RELEASES),
      delete: RELEASES.delete.bind(RELEASES), list: RELEASES.list.bind(RELEASES),
      createMultipartUpload: RELEASES.createMultipartUpload.bind(RELEASES),
      resumeMultipartUpload: RELEASES.resumeMultipartUpload.bind(RELEASES),
      put: ((key, value, options) => {
        if (key === STATUS_KEY) return Promise.reject(new Error('Status storage unavailable'));
        return RELEASES.put(key, value, options);
      }) as R2Bucket['put'],
    };
    await expect(synchronize(bindings({ RELEASES: failingBucket }))).rejects.toThrow('Status storage unavailable');
    expect((await synchronize(bindings())).ready).toEqual([tag]);
  });

  it('reports releases deferred by the batch deadline', async () => {
    const { release, network } = await fixture();
    const start = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
    network.mockImplementationOnce(async () => {
      clock.mockReturnValue(start + 7 * 60_000 + 1);
      return Response.json([release]);
    });
    const result = await synchronize(bindings());
    expect(result.pending).toEqual([tag]);
    expect(result.errors).toEqual([]);
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('rejects an unexpected GitHub API redirect without forwarding credentials', async () => {
    const { network } = await fixture();
    network.mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } }))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }));
    expect((await synchronize(bindings({ GITHUB_TOKEN: 'private-test-token' }))).errors[0].message).toContain('503');
    expect(network).toHaveBeenCalledTimes(2);
    expect(network.mock.calls[0][1]?.redirect).toBe('manual');
    expect(new Headers(network.mock.calls[1][1]?.headers).has('Authorization')).toBe(false);
  });

  it('uses the existing metadata proxy on shared GitHub API rate limits without requiring source asset IDs', async () => {
    const { network } = await fixture();
    network.mockResolvedValueOnce(new Response('rate limited', { status: 403 }));
    const first = await synchronize(bindings());
    expect(first.metadataSource).toBe('launcher-api');
    expect(first.errors).toEqual([]);
    expect(first.uploaded).toBe(2);
    const second = await synchronize(bindings());
    expect(second.errors).toEqual([]);
    expect(second.ready).toEqual([tag]);
  });

  it('executes synchronization from the scheduled handler', async () => {
    await fixture();
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: '*/10 * * * *' }), bindings(), ctx);
    await waitOnExecutionContext(ctx);
    expect(await env.RELEASES.head(objectKey(tag, setup))).not.toBeNull();
  });
});

describe('download gateway', () => {
  it('serves a published asset with hash ETag and records declared response bytes', async () => {
    await seed();
    const { response, text } = await call(downloadPath(tag, setup));
    expect(response.status).toBe(200);
    expect(text).toBe('0123456789');
    expect(response.headers.get('Content-Disposition')).toContain(setup);
    expect(response.headers.get('ETag')).toContain('sha256-');
    const recorded = await env.STATS.prepare('SELECT SUM(response_bytes) AS bytes FROM traffic_bucket').first<number>('bytes');
    expect(recorded).toBe(10);
  });

  it.each([['bytes=2-4', '234', 'bytes 2-4/10'], ['bytes=-3', '789', 'bytes 7-9/10'], ['bytes=7-', '789', 'bytes 7-9/10']])('supports range %s', async (range, expected, contentRange) => {
    await seed();
    const { response, text } = await call(downloadPath(tag, setup), { headers: { Range: range } });
    expect(response.status).toBe(206);
    expect(text).toBe(expected);
    expect(response.headers.get('Content-Range')).toBe(contentRange);
    expect(response.headers.get('Content-Length')).toBe('3');
  });

  it('rejects unsupported multi-range requests', async () => {
    await seed();
    const { response } = await call(downloadPath(tag, setup), { headers: { Range: 'bytes=0-1,4-5' } });
    expect(response.status).toBe(416);
    expect(response.headers.get('Content-Range')).toBe('bytes */10');
  });

  it('returns a full file when If-Range does not match', async () => {
    await seed();
    const { response, text } = await call(downloadPath(tag, setup), { headers: { Range: 'bytes=0-2', 'If-Range': '"old"' } });
    expect(response.status).toBe(200);
    expect(text).toHaveLength(10);
  });

  it('honors an If-Range date only when it matches Last-Modified', async () => {
    const release = await seed();
    const date = new Date(release.mirroredAt);
    const path = downloadPath(tag, setup);
    const matching = await call(path, { headers: { Range: 'bytes=0-2', 'If-Range': date.toUTCString() } });
    expect(matching.response.status).toBe(206);
    const later = new Date(date.getTime() + 60_000);
    const different = await call(path, { headers: { Range: 'bytes=0-2', 'If-Range': later.toUTCString() } });
    expect(different.response.status).toBe(200);
  });

  it('returns metadata without a body or download bytes for HEAD', async () => {
    await seed();
    const { response, bytes } = await call(downloadPath(tag, setup), { method: 'HEAD' });
    expect(response.headers.get('Content-Length')).toBe('10');
    expect(bytes.byteLength).toBe(0);
    expect(await env.STATS.prepare('SELECT SUM(response_bytes) AS bytes FROM traffic_bucket').first<number>('bytes')).toBe(0);
  });

  it('handles weak If-None-Match and preconditions without download bytes', async () => {
    const release = await seed();
    const { response } = await call(downloadPath(tag, setup), { headers: { 'If-None-Match': `W/"sha256-${release.files[0].sha256}"` } });
    expect(response.status).toBe(304);
    expect(response.headers.get('Content-Length')).toBeNull();
    expect((await call(downloadPath(tag, setup), { headers: { 'If-Match': '"old"' } })).response.status).toBe(412);
  });

  it('does not expose unfinished packages or internal state keys', async () => {
    await env.RELEASES.put(objectKey(tag, setup), 'unverified');
    expect((await call(downloadPath(tag, setup))).response.status).toBe(404);
    expect((await call('/_state/catalog.json')).response.status).toBe(404);
  });

  it('enforces bearer access before cached responses and marks authenticated responses private', async () => {
    await seed();
    await call(downloadPath(tag, setup));
    expect((await call(downloadPath(tag, setup), {}, { DOWNLOAD_TOKEN: 'restricted' })).response.status).toBe(401);
    const allowed = await call(downloadPath(tag, setup), { headers: { Authorization: 'Bearer restricted' } }, { DOWNLOAD_TOKEN: 'restricted' });
    expect(allowed.text).toBe('0123456789');
    expect(allowed.response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(allowed.response.headers.get('X-Mirror-Source')).toBe('r2');
  });

  it('limits cache hits as well as misses', async () => {
    await seed();
    await call(downloadPath(tag, setup));
    const blocked = await call(downloadPath(tag, setup), {}, { DOWNLOAD_LIMITER: { limit: vi.fn(async () => ({ success: false })) } });
    expect(blocked.response.status).toBe(429);
    expect(blocked.response.headers.get('Retry-After')).toBe('60');
  });

  it.each([
    ['GET', downloadPath(tag, setup)],
    ['HEAD', `/downloads/%76${tag.slice(1)}/%43${setup.slice(1)}`],
  ])('records the validated asset for a rate-limited %s download', async (method, path) => {
    await seed();
    const clientIp = '192.0.2.10';
    const log = vi.spyOn(console, 'log');
    const { response } = await call(path, { method, headers: { 'CF-Connecting-IP': clientIp } }, {
      DOWNLOAD_LIMITER: { limit: async () => ({ success: false }) },
    });
    expect(response.status).toBe(429);
    expect(response.headers.get('X-Mirror-Source')).toBeNull();
    const metric = { route: 'download', tag, file: setup, method, source: 'none', status: 429 };
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: 'download_request', ...metric, responseBytes: 0 }));
    expect(JSON.stringify(log.mock.calls)).not.toContain(clientIp);

    const headers = { Authorization: 'Bearer test-administrator-token' };
    const stats = await call(`/v1/admin/stats?tag=${tag}&file=${setup}&table=requests`, { headers });
    const data = JSON.parse(stats.text);
    expect(data.rows.items).toEqual([expect.objectContaining({ ...metric, requests: 1, declaredResponseBytes: 0 })]);
    expect(data.downloads).toBe(0);
    const files = await call(`/v1/admin/stats?tag=${tag}&file=${setup}`, { headers });
    expect(JSON.parse(files.text).rows.items).toEqual([]);
  });

  it.each([
    ['/v1/health', 429],
    [`/${downloadPath(tag, setup)}`, 429],
    [`/v1/downloads/${tag}/%ZZ`, 429],
    [`/v1/downloads/${tag}/Cafe.Launcher_v9.9.9_setup.exe`, 429],
    [`${downloadPath(tag, setup)}?token=sensitive-query`, 400],
  ])('does not attribute rejected path %s to a download', async (path, status) => {
    const log = vi.spyOn(console, 'log');
    const { response } = await call(path, {}, { DOWNLOAD_LIMITER: { limit: async () => ({ success: false }) } });
    expect(response.status).toBe(status);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ route: 'unknown', tag: '', file: '', status }));
    expect(JSON.stringify(log.mock.calls)).not.toContain('sensitive-query');
  });

  it('audits binding failures and responds with a sanitized 503', async () => {
    const log = vi.spyOn(console, 'log');
    const { response, text } = await call('/v1/health', {}, {
      DOWNLOAD_LIMITER: { limit: async () => { throw new Error('binding details'); } },
    });
    expect(response.status).toBe(503);
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(text).toBe('Service temporarily unavailable');
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: 'download_request', status: 503 }));
  });

  it('rejects write methods and token-in-query access', async () => {
    expect((await call(downloadPath(tag, setup), { method: 'PUT' })).response.status).toBe(405);
    expect((await call('/releases?token=secret')).response.status).toBe(400);
  });

  it('protects manual sync and sync status', async () => {
    const network = vi.spyOn(globalThis, 'fetch');
    const { response } = await call('/admin/sync', { method: 'POST' });
    expect(response.status).toBe(401);
    expect(response.headers.get('WWW-Authenticate')).toBe('Bearer realm="admin"');
    expect(network).not.toHaveBeenCalled();
    expect((await call('/admin/status', { headers: { Authorization: 'Bearer test-administrator-token' } })).response.status).toBe(200);
  });

  it('returns the permitted methods for authenticated requests to admin endpoints', async () => {
    const headers = { Authorization: 'Bearer test-administrator-token' };
    const sync = await call('/admin/sync', { headers });
    expect(sync.response.status).toBe(405);
    expect(sync.response.headers.get('Allow')).toBe('POST');
    const status = await call('/v1/admin/status', { method: 'POST', headers });
    expect(status.response.status).toBe(405);
    expect(status.response.headers.get('Allow')).toBe('GET, HEAD');
  });

  it('serves the management page without credentials while JSON admin routes stay protected', async () => {
    const page = await call('/admin');
    expect(page.response.status).toBe(200);
    expect(page.response.headers.get('Content-Type')).toContain('text/html');
    expect(page.response.headers.get('Content-Security-Policy')).toContain("connect-src 'self'");
    expect(page.response.headers.get('Content-Security-Policy')).toContain("script-src 'self'");
    expect(page.text).toContain('Cafe Launcher 下载镜像');
    expect((await call('/admin/')).response.status).toBe(200);
    expect((await call('/admin', { method: 'POST' })).response.status).toBe(405);
    expect((await call('/admin/status')).response.status).toBe(401);
    expect((await call('/admin/stats')).response.status).toBe(401);
    const script = ADMIN_ASSETS.find((asset) => asset.type.includes('javascript'))!;
    const style = ADMIN_ASSETS.find((asset) => asset.type.includes('css'))!;
    expect((await call(script.path)).response.headers.get('Content-Type')).toContain('text/javascript');
    expect((await call(style.path)).response.headers.get('Content-Type')).toContain('text/css');
    expect(page.text).not.toContain('<script>');
  });

  it('rejects non-ASCII credentials with matching character length without throwing', async () => {
    const token = 'é'.repeat('test-administrator-token'.length);
    expect((await call('/admin/status', { headers: { Authorization: `Bearer ${token}` } })).response.status).toBe(401);
  });

  it('returns zero summary counters for an empty statistics database', async () => {
    const result = await call('/admin/stats', { headers: { Authorization: 'Bearer test-administrator-token' } });
    expect(JSON.parse(result.text)).toMatchObject({
      timeZone: 'UTC',
      dataSince: null,
      summary: { requests: 0, declaredResponseBytes: 0, rejectedOrFailedRequests: 0, averageHandlerMs: 0 },
    });
  });

  it('aggregates repeated downloads including cache hits and restricts statistics to administrators', async () => {
    await seed();
    await call(downloadPath(tag, setup));
    const second = await call(downloadPath(tag, setup));
    expect(second.response.headers.get('X-Mirror-Source')).toBe('cache');
    expect((await call('/admin/stats')).response.status).toBe(401);
    const stats = await call('/admin/stats?table=requests', { headers: { Authorization: 'Bearer test-administrator-token' } });
    const rows = JSON.parse(stats.text).rows.items.filter((row: { route: string }) => row.route === 'download');
    expect(rows.reduce((sum: number, row: { requests: number }) => sum + row.requests, 0)).toBe(2);
    expect(rows.reduce((sum: number, row: { declaredResponseBytes: number }) => sum + row.declaredResponseBytes, 0)).toBe(20);
  });

  it('counts completed full downloads per file and excludes partial or metadata requests', async () => {
    await seed();
    await call(downloadPath(tag, setup));
    await call(downloadPath(tag, setup));
    await call(downloadPath(tag, setup), { method: 'HEAD' });
    await call(downloadPath(tag, setup), { headers: { Range: 'bytes=0-4' } });
    const stats = await call('/admin/stats', { headers: { Authorization: 'Bearer test-administrator-token' } });
    const payload = JSON.parse(stats.text);
    expect(payload.downloadMetric).toContain('GET 200');
    expect(payload.rows.items).toEqual([
      { tag, file: setup, downloads: 2, declaredResponseBytes: 20 },
    ]);
  });

  it('does not serve the release catalog at the interface root', async () => {
    await seed();
    expect((await call('/')).response.status).toBe(404);
    expect((await call('/', { method: 'HEAD' })).response.status).toBe(404);
  });

  it('serves the same interface under the /v1 version prefix', async () => {
    await seed();
    const catalog = await call('/v1/releases');
    expect(catalog.response.status).toBe(200);
    expect(JSON.parse(catalog.text).releases[0].files[0].url).toBe(downloadPath(tag, setup));
    expect((await call(`/v1/downloads/${tag}/${setup}`)).response.status).toBe(200);
    expect((await call('/v1/admin/status', { headers: { Authorization: 'Bearer test-administrator-token' } })).response.status).toBe(200);
    expect((await call('/v1')).response.status).toBe(404);
  });

  it('returns only completed releases and public download URLs', async () => {
    await seed();
    const { text } = await call('/releases');
    const catalog = JSON.parse(text);
    expect(catalog.releases[0].files[0].url).toBe(downloadPath(tag, setup));
    expect(catalog.releases[0].files[0].url).toContain('/v1/downloads/');
    expect(text).not.toContain('_state/');
  });

  it('excludes authorization, IP addresses and query values from explicit logs', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await call('/releases?token=sensitive-query', { headers: { Authorization: 'Bearer sensitive-token', 'CF-Connecting-IP': '192.0.2.1' } });
    const output = JSON.stringify(log.mock.calls);
    expect(output).not.toContain('sensitive');
    expect(output).not.toContain('192.0.2.1');
  });
});

describe('input boundaries', () => {
  it('decodes download parameters once and supports versioned and legacy paths', async () => {
    await seed();
    const path = `/downloads/${tag}/%43${setup.slice(1)}`;
    expect((await call(`/v1${path}`)).text).toBe('0123456789');
    expect((await call(path)).text).toBe('0123456789');
  });
  it.each(['/downloads/v1.2.3/%2e%2e%2fsecret', '/downloads/v1.2.3/%ZZ', '/downloads/main/SHA256SUMS', '/downloads/v1.2.3/Cafe.Launcher_v9.9.9_setup.exe', '/v1/downloads/v1.2.3/%2e%2e%2fsecret'])('rejects invalid paths %s', async path => {
    expect((await call(path)).response.status).toBe(404);
  });
  it.each(['bytes=-0', 'bytes=10-', 'bytes=4-1', 'bytes=9007199254740992-', 'items=0-1'])('rejects invalid ranges %s', range => {
    expect(parseRange(range, 10)).toBe(false);
  });
  it('rejects duplicate checksum entries', () => {
    const line = `${'a'.repeat(64)}  ${setup}\n`;
    expect(() => parseManifest(line + line, tag)).toThrow('duplicate');
  });
});

describe('OpenAPI documentation', () => {
  it('publishes canonical routes and distinct bearer schemes', async () => {
    const { response, text } = await call('/openapi.json', {}, { DOWNLOAD_TOKEN: 'restricted' });
    expect(response.status).toBe(200);
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const document = JSON.parse(text);
    expect(document.openapi).toBe('3.1.0');
    expect(document.security).toEqual([{}, { downloadBearer: [] }]);
    expect(document.components.securitySchemes.adminBearer.scheme).toBe('bearer');
    expect(document.paths['/v1/admin/sync'].post.security).toEqual([{ adminBearer: [] }]);
    expect(document.paths['/v1/admin/sync'].post.responses['409'].content['application/json'].schema.properties.locked.type).toBe('boolean');
    expect(document.paths['/v1/admin/stats'].get.parameters.map((parameter: { name: string }) => parameter.name))
      .toEqual(['days', 'tz', 'tag', 'file', 'table', 'limit', 'offset', 'sort', 'order']);
    expect(document.paths['/v1/admin/releases'].get.security).toEqual([{ adminBearer: [] }]);
    expect(document.paths['/v1/admin/sync/history'].get.security).toEqual([{ adminBearer: [] }]);
    expect(document.paths['/v1/downloads/{tag}/{file}'].get.responses['412']).toBeDefined();
    expect(document.paths['/releases']).toBeUndefined();
  });

  it('applies the query policy to the documentation routes', async () => {
    expect((await call('/docs')).response.status).toBe(200);
    expect((await call('/openapi.json?unused=1')).response.status).toBe(400);
  });
});

describe('extended administration', () => {
  const headers = { Authorization: 'Bearer test-administrator-token' };

  it('does not record dashboard traffic in the statistics bucket', async () => {
    await call('/admin/stats', { headers });
    const count = await env.STATS.prepare(
      "SELECT COUNT(*) AS total FROM traffic_bucket WHERE route IN ('admin', 'admin_page')",
    ).first<number>('total');
    expect(count).toBe(0);
  });

  it('excludes existing dashboard rows from statistics', async () => {
    const bucket = Math.floor(Date.now() / 900_000) * 900;
    const insert = env.STATS.prepare(`INSERT INTO traffic_bucket
      (bucket, route, tag, file, method, source, status, requests, response_bytes)
      VALUES (?, ?, ?, ?, 'GET', 'none', ?, ?, ?)`);
    await env.STATS.batch([
      insert.bind(bucket, 'download', tag, setup, 200, 2, 20),
      insert.bind(bucket, 'admin', '', '', 200, 9, 0),
      insert.bind(bucket, 'admin_page', '', '', 200, 7, 0),
    ]);
    const stats = await call('/admin/stats?days=1&table=requests', { headers });
    expect(stats.response.status).toBe(200);
    const data = JSON.parse(stats.text);
    expect(data.summary.requests).toBe(2);
    expect(data.daily.at(-1).requests).toBe(2);
    expect(data.rows.total).toBe(1);
    expect(data.rows.items).toEqual([
      expect.objectContaining({ route: 'download', tag, file: setup, requests: 2, declaredResponseBytes: 20 }),
    ]);
  });

  it('filters all statistics on the same UTC interval and fills days without requests', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const bucket = Math.floor(Date.now() / 900_000) * 900;
    const oldBucket = Math.floor(Date.UTC(2000, 0, 1) / 1000);
    const insert = env.STATS.prepare(`INSERT INTO traffic_bucket
      (bucket, route, tag, file, method, source, status, requests, response_bytes)
      VALUES (?, 'download', ?, ?, 'GET', 'r2', ?, ?, ?)`);
    await env.STATS.batch([
      insert.bind(bucket, tag, setup, 200, 3, 30),
      insert.bind(bucket, tag, setup, 206, 2, 8),
      insert.bind(bucket, tag, zip, 200, 7, 70),
      insert.bind(bucket, 'v2.0.0', setup, 200, 6, 60),
      insert.bind(oldBucket, tag, setup, 200, 4, 40),
    ]);
    const stats = await call(`/admin/stats?days=7&tag=${tag}&file=SETUP&table=requests`, { headers });
    expect(stats.response.status).toBe(200);
    const data = JSON.parse(stats.text);
    expect(data.period).toMatchObject({ days: 7, through: today });
    expect(data.summary).toEqual({
      requests: 5, declaredResponseBytes: 38, rejectedOrFailedRequests: 0, averageHandlerMs: 0,
    });
    expect(data.downloads).toBe(3);
    expect(data.daily).toHaveLength(7);
    expect(data.daily[0]).toMatchObject({ requests: 0, downloads: 0 });
    expect(data.daily.at(-1)).toMatchObject({ day: today, requests: 5, downloads: 3 });
    expect(data.rows.total).toBe(2);
    expect(data.rows.items).toHaveLength(2);
    const files = await call(`/admin/stats?days=7&tag=${tag}&file=SETUP`, { headers });
    expect(JSON.parse(files.text).rows.items).toEqual([
      { tag, file: setup, downloads: 3, declaredResponseBytes: 30 },
    ]);
  });

  it.each(['days=91', 'days=0', 'days=1e1', 'days=7&days=30', 'file=', 'tag=main', 'token=secret'])('rejects invalid statistics filters %s', async query => {
    expect((await call(`/v1/admin/stats?${query}`, { headers })).response.status).toBe(400);
  });

  it('requires admin credentials even when downloads use a different token', async () => {
    await seed();
    const options = { DOWNLOAD_TOKEN: 'restricted' };
    expect((await call('/v1/releases', {}, options)).response.status).toBe(401);
    expect((await call('/v1/admin/releases', {}, options)).response.status).toBe(401);
    expect((await call('/v1/admin/sync/history', {}, options)).response.status).toBe(401);
    const result = await call('/v1/admin/releases', { headers }, options);
    expect(result.response.status).toBe(200);
    expect(JSON.parse(result.text).releases[0].files[0].url).toBe(downloadPath(tag, setup));
    expect((await call('/v1/admin/releases?days=7', { headers }, options)).response.status).toBe(400);
  });

  it('retains the legacy sync status in history and distinguishes scheduled and manual attempts', async () => {
    const previous = {
      startedAt: '2026-11-08T10:00:00Z', finishedAt: '2026-11-08T10:01:00Z', uploaded: 0, uploadedBytes: 0,
      ready: [], pending: [], errors: [], locked: false, metadataSource: '',
    };
    await env.RELEASES.put(STATUS_KEY, JSON.stringify(previous));
    await fixture();
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: '*/10 * * * *' }), bindings(), ctx);
    await waitOnExecutionContext(ctx);
    const manual = JSON.parse((await call('/v1/admin/sync', { method: 'POST', headers })).text);
    const history = JSON.parse((await call('/v1/admin/sync/history', { headers })).text);
    expect(history).toMatchObject({ active: false, limit: 20 });
    expect(history.runs).toEqual([
      { ...manual, trigger: 'manual' }, expect.objectContaining({ trigger: 'scheduled', pending: [tag] }),
      { ...previous, trigger: 'unknown' },
    ]);
    expect(JSON.parse((await call('/v1/admin/status', { headers })).text)).toEqual(manual);

    await env.RELEASES.put('_state/sync-lock', 'other', { customMetadata: { expires: String(Date.now() + 60_000) } });
    expect((await call('/v1/admin/sync', { method: 'POST', headers })).response.status).toBe(409);
    expect(JSON.parse((await call('/v1/admin/sync/history', { headers })).text)).toEqual({ ...history, active: true });
  });

  it('keeps a failed manual batch and evicts history beyond the retention limit', async () => {
    const priorRuns = Array.from({ length: 20 }, (_, index) => ({
      startedAt: '2026-11-08T10:00:00Z', finishedAt: '2026-11-08T10:01:00Z', uploaded: index, uploadedBytes: 0,
      ready: [], pending: [], errors: [], locked: false, metadataSource: 'github', trigger: 'scheduled',
    }));
    await env.RELEASES.put(STATUS_KEY, JSON.stringify({ ...priorRuns[0], runs: priorRuns }));
    const { network } = await fixture();
    network.mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }));
    const failed = await call('/v1/admin/sync', { method: 'POST', headers });
    expect(failed.response.status).toBe(502);
    const history = JSON.parse((await call('/v1/admin/sync/history', { headers })).text);
    expect(history.runs).toEqual([{ ...JSON.parse(failed.text), trigger: 'manual' }, ...priorRuns.slice(0, 19)]);
  });

  it('aggregates exact local days across the +08:00 midnight boundary', async () => {
    const ranges = localDayRanges(Date.now(), 2, 'Asia/Shanghai');
    const insert = env.STATS.prepare(`INSERT INTO traffic_bucket
      (bucket, route, tag, file, method, source, status, requests, response_bytes)
      VALUES (?, 'download', ?, ?, 'GET', 'r2', 200, ?, ?)`);
    await env.STATS.batch([
      insert.bind(ranges[1].start - 900, tag, setup, 1, 10),
      insert.bind(ranges[1].start, tag, setup, 2, 20),
    ]);
    const stats = await call('/admin/stats?days=2&tz=Asia/Shanghai&table=files', { headers });
    expect(stats.response.status).toBe(200);
    const data = JSON.parse(stats.text);
    expect(data).toMatchObject({ timeZone: 'Asia/Shanghai', period: { days: 2, through: ranges[1].day } });
    expect(data.daily.map((row: { day: string; requests: number }) => [row.day, row.requests])).toEqual([
      [ranges[0].day, 1],
      [ranges[1].day, 2],
    ]);
    expect(data.rows.items).toEqual([{ tag, file: setup, downloads: 3, declaredResponseBytes: 30 }]);
  });

  it('pages and sorts server-side with exact totals', async () => {
    const bucket = Math.floor(Date.now() / 900_000) * 900;
    const insert = env.STATS.prepare(`INSERT INTO traffic_bucket
      (bucket, route, tag, file, method, source, status, requests, response_bytes)
      VALUES (?, 'download', ?, ?, 'GET', 'r2', 200, ?, ?)`);
    await env.STATS.batch([
      insert.bind(bucket, tag, setup, 10, 100),
      insert.bind(bucket, tag, zip, 5, 50),
      insert.bind(bucket, 'v2.0.0', setup, 7, 70),
    ]);
    const first = await call('/admin/stats?days=7&table=files&limit=1&offset=0&sort=downloads&order=desc', { headers });
    const firstData = JSON.parse(first.text);
    expect(firstData.rows).toMatchObject({ total: 3, limit: 1, offset: 0, sort: 'downloads', order: 'desc' });
    expect(firstData.rows.items).toEqual([{ tag, file: setup, downloads: 10, declaredResponseBytes: 100 }]);
    const second = await call('/admin/stats?days=7&table=files&limit=1&offset=1&sort=downloads&order=desc', { headers });
    expect(JSON.parse(second.text).rows.items[0].tag).toBe('v2.0.0');
    expect((await call('/admin/stats?table=files&sort=status', { headers })).response.status).toBe(400);
  });

  it('exports filtered rows as UTF-8 CSV', async () => {
    const bucket = Math.floor(Date.now() / 900_000) * 900;
    const insert = env.STATS.prepare(`INSERT INTO traffic_bucket
      (bucket, route, tag, file, method, source, status, requests, response_bytes)
      VALUES (?, 'download', ?, ?, 'GET', 'r2', 200, ?, ?)`);
    await env.STATS.batch([
      insert.bind(bucket, tag, setup, 2, 20),
      insert.bind(bucket, 'v2.0.0', setup, 1, 10),
    ]);
    const result = await call(`/admin/stats/export?days=7&tag=${tag}`, { headers });
    expect(result.response.status).toBe(200);
    expect(result.response.headers.get('Content-Type')).toContain('text/csv');
    expect([...new Uint8Array(result.bytes).slice(0, 3)]).toEqual([0xEF, 0xBB, 0xBF]);
    expect(result.text.startsWith('tag,file,downloads,declaredResponseBytes')).toBe(true);
    expect(result.text).toContain(`${tag},${setup},2,20`);
    expect(result.text).not.toContain('v2.0.0');
  });

  it('returns structured errors for invalid admin requests', async () => {
    const invalid = await call('/v1/admin/stats?tz=Not/AZone', { headers });
    expect(invalid.response.status).toBe(400);
    expect(JSON.parse(invalid.text)).toMatchObject({ error: { code: 'invalid_query', details: { field: 'tz' } } });
    const denied = await call('/v1/admin/stats');
    expect(denied.response.status).toBe(401);
    expect(JSON.parse(denied.text)).toMatchObject({ error: { code: 'unauthorized' } });
    const policy = await call('/v1/admin/status?days=7', { headers });
    expect(policy.response.status).toBe(400);
    expect(JSON.parse(policy.text)).toMatchObject({ error: { code: 'invalid_query' } });
  });

  it('deletes buckets older than the retention window once per day', async () => {
    const now = Date.parse('2026-11-26T12:00:00Z');
    const insert = env.STATS.prepare(`INSERT INTO traffic_bucket
      (bucket, route, tag, file, method, source, status, requests, response_bytes)
      VALUES (?, 'download', ?, ?, 'GET', 'r2', 200, 1, 10)`);
    await env.STATS.batch([
      insert.bind(Math.floor(now / 1000) - 10 * 86_400, tag, setup),
      insert.bind(Math.floor(now / 1000) - 93 * 86_400, tag, zip),
    ]);
    await cleanupStatistics(bindings(), now);
    expect(await env.STATS.prepare('SELECT COUNT(*) AS total FROM traffic_bucket').first<number>('total')).toBe(1);
    await env.STATS.prepare(`INSERT INTO traffic_bucket
      (bucket, route, tag, file, method, source, status, requests, response_bytes)
      VALUES (?, 'download', ?, ?, 'GET', 'r2', 200, 1, 10)`).bind(
      Math.floor(now / 1000) - 93 * 86_400, tag, setup,
    ).run();
    await cleanupStatistics(bindings(), now + 60_000);
    expect(await env.STATS.prepare('SELECT COUNT(*) AS total FROM traffic_bucket').first<number>('total')).toBe(2);
  });
});

describe('time zone boundaries', () => {
  it('produces 23 and 25 hour local days across DST transitions', () => {
    const spring = localDayRanges(Date.parse('2026-03-10T12:00:00Z'), 3, 'America/New_York');
    const march8 = spring.find((range) => range.day === '2026-03-08')!;
    expect((march8.end - march8.start) / 3600).toBe(23);
    const fall = localDayRanges(Date.parse('2026-11-03T12:00:00Z'), 3, 'America/New_York');
    const november1 = fall.find((range) => range.day === '2026-11-01')!;
    expect((november1.end - november1.start) / 3600).toBe(25);
  });

  it('keeps +05:45 local day boundaries aligned to 15-minute buckets', () => {
    const timeZone = 'Asia/Kathmandu';
    const [day] = localDayRanges(Date.parse('2026-11-26T12:00:00Z'), 1, timeZone);
    expect(day.start % 900).toBe(0);
    expect(day.end % 900).toBe(0);
    expect(localDateOf(day.start * 1000, timeZone)).toBe(day.day);
    expect(localDateOf(day.end * 1000 - 1000, timeZone)).toBe(day.day);
  });
});
