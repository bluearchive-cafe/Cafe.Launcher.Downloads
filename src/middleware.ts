import { createMiddleware } from 'hono/factory';
import { adminError, authorized, errorResponse, isAdminApiPath, methodNotAllowed } from './http';
import { recordRequest } from './statistics';
import type { AppContext, AppEnv, Audit } from './types';

export const requestAudit = createMiddleware<AppEnv>(async (c, next) => {
	const started = Date.now();
	const audit: Audit = { route: 'unknown', tag: '', file: '', source: 'none' };
	c.set('audit', audit);
	await next();

	c.header('X-Content-Type-Options', 'nosniff');
	c.header('Referrer-Policy', 'no-referrer');
	if (audit.route === 'download' && c.res.status !== 429) c.header('X-Mirror-Source', audit.source);
	const requestMethod = c.req.raw.method;
	const method = ['GET', 'HEAD', 'POST', 'OPTIONS'].includes(requestMethod) ? requestMethod : 'OTHER';
	const { status, headers } = c.res;
	const responseBytes = method === 'GET' && audit.route === 'download' && (status === 200 || status === 206)
		? Number(headers.get('Content-Length') ?? 0)
		: 0;
	const entry = { event: 'download_request', ...audit, method, status, responseBytes, durationMs: Date.now() - started };
	console.log(entry);
	if (audit.route !== 'admin' && audit.route !== 'admin_page') {
		c.executionCtx.waitUntil(recordRequest(c.env.STATS, entry).catch(() => {
			console.error({ event: 'statistics_write_failed' });
		}));
	}
});

export function adminAccess(c: AppContext): Response | undefined {
	if (!authorized(c.req.raw, c.env.ADMIN_TOKEN)) {
		return adminError(401, 'unauthorized', 'Administrator credentials required', {
			'WWW-Authenticate': 'Bearer realm="admin"',
		});
	}
}

export async function publicAccess(c: AppContext): Promise<Response | undefined> {
	const request = c.req.raw;
	if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed('GET, HEAD');
	if (c.env.DOWNLOAD_TOKEN && !authorized(request, c.env.DOWNLOAD_TOKEN)) {
		return errorResponse(401, 'Download credentials required', { 'WWW-Authenticate': 'Bearer realm="downloads"' });
	}
	// Limit anonymous traffic by IP without including the IP in request metrics.
	const { success } = await c.env.DOWNLOAD_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' });
	if (!success) {
		const asset = c.get('downloadAsset');
		if (asset) Object.assign(c.get('audit'), asset, { route: 'download' });
		return errorResponse(429, 'Too many requests', { 'Retry-After': '60' });
	}
}
