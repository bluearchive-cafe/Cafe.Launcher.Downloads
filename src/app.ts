import { fromHono } from 'chanfana';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { adminError, adminMethodNotAllowed, errorResponse, isAdminApiPath, methodNotAllowed } from './http';
import { adminAccess, publicAccess, requestAudit } from './middleware';
import { API_PREFIX, validName, validTag } from './releases';
import { AdminCatalog, AdminStats, AdminStatsExport, AdminStatus, AdminSync, AdminSyncHistory, adminAssets, adminPage } from './routes/admin';
import { DownloadAsset } from './routes/download';
import { Health } from './routes/health';
import { ReleaseCatalog } from './routes/releases';
import type { AppEnv } from './types';

const admin = `${API_PREFIX}/admin`;
const downloadRoute = `${API_PREFIX}/downloads/:tag/:file`;
const docs = '/docs';
const redoc = '/redocs';
const schema = '/openapi.json';
const documentation = new Set([docs, redoc, schema, '/openapi.yaml']);

export const app = new Hono<AppEnv>({
	getPath(request) {
		// Match literal route segments. Hono decodes the download parameters after routing.
		const { pathname } = new URL(request.url);
		if (
			pathname === '/health' ||
			pathname === '/releases' ||
			pathname === '/admin' ||
			pathname.startsWith('/downloads/') ||
			pathname.startsWith('/admin/')
		) {
			return API_PREFIX + pathname;
		}
		return pathname;
	},
});

// Register middleware before Chanfana creates the documentation routes.
app.use(requestAudit);
app.use(downloadRoute, async (c, next) => {
	const { tag, file } = c.req.param();
	if (validTag(tag) && validName(tag, file)) c.set('downloadAsset', { tag, file });
	await next();
});
app.use(async (c, next) => {
	const path = c.req.path;
	if (path !== `${admin}/stats` && path !== `${admin}/stats/export` && new URL(c.req.url).search) {
		return isAdminApiPath(path)
			? adminError(400, 'invalid_query', 'Query parameters are not supported')
			: errorResponse(400, 'Query parameters are not supported');
	}
	if (path === admin || path === `${admin}/` || adminAssets.has(path)) {
		c.get('audit').route = 'admin_page';
	} else if (path.startsWith(`${admin}/`)) {
		c.get('audit').route = 'admin';
		const denied = adminAccess(c);
		if (denied) return denied;
	} else if (!documentation.has(path)) {
		const denied = await publicAccess(c);
		if (denied) return denied;
	}
	await next();
});

app.onError((error, c) => {
	if (error instanceof HTTPException && error.status < 500) return error.getResponse();
	const { route, tag, file } = c.get('audit');
	const detail = error instanceof Error
		? { name: error.name, message: error.message, stack: error.stack }
		: { message: String(error) };
	console.error({ event: 'request_error', route, tag, file, error: detail });
	return isAdminApiPath(c.req.path)
		? adminError(503, 'unavailable', 'Service temporarily unavailable')
		: errorResponse(503, 'Service temporarily unavailable');
});

const openapi = fromHono(app, {
	docs_url: docs,
	redoc_url: redoc,
	openapi_url: schema,
	openapiVersion: '3.1',
	schema: {
		info: {
			title: 'Cafe Launcher OpenAPI',
			version: '1.0.0',
			description: 'Release downloads and mirror administration for Cafe Launcher.',
		},
		security: [{}, { downloadBearer: [] }],
	},
});

openapi.registry.registerComponent('securitySchemes', 'downloadBearer', {
	type: 'http', scheme: 'bearer', description: 'Required on public endpoints when DOWNLOAD_TOKEN is configured.',
});
openapi.registry.registerComponent('securitySchemes', 'adminBearer', {
	type: 'http', scheme: 'bearer', description: 'Administrator credential configured as ADMIN_TOKEN.',
});

app.get(admin, adminPage);
app.get(`${admin}/`, adminPage);
for (const [path, asset] of adminAssets) {
	app.get(path, () => new Response(asset.body, {
		headers: { 'Content-Type': asset.type, 'Cache-Control': 'public, max-age=31536000, immutable' },
	}));
}
openapi.get(`${API_PREFIX}/health`, Health);
openapi.get(`${API_PREFIX}/releases`, ReleaseCatalog);
openapi.get(downloadRoute, DownloadAsset);
openapi.get(`${admin}/status`, AdminStatus);
openapi.get(`${admin}/stats`, AdminStats);
openapi.get(`${admin}/stats/export`, AdminStatsExport);
openapi.get(`${admin}/releases`, AdminCatalog);
openapi.get(`${admin}/sync/history`, AdminSyncHistory);
openapi.post(`${admin}/sync`, AdminSync);

for (const path of [admin, `${admin}/`, ...adminAssets.keys(), `${admin}/status`, `${admin}/stats`, `${admin}/stats/export`, `${admin}/releases`, `${admin}/sync/history`]) {
	app.all(path, () => isAdminApiPath(path) ? adminMethodNotAllowed('GET, HEAD') : methodNotAllowed('GET, HEAD'));
}
app.all(`${admin}/sync`, () => adminMethodNotAllowed('POST'));
