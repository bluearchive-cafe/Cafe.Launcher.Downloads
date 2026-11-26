import { fromHono } from 'chanfana';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { errorResponse, methodNotAllowed } from './http';
import { adminAccess, publicAccess, requestAudit } from './middleware';
import { API_PREFIX } from './releases';
import { AdminStats, AdminStatus, AdminSync, adminPage } from './routes/admin';
import { DownloadAsset } from './routes/download';
import { Health } from './routes/health';
import { ReleaseCatalog } from './routes/releases';
import type { AppEnv } from './types';

const admin = `${API_PREFIX}/admin`;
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
app.use(async (c, next) => {
	if (new URL(c.req.url).search) return errorResponse(400, 'Query parameters are not supported');
	const path = c.req.path;
	if (path === admin || path === `${admin}/`) {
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
	console.error({ event: 'request_error', route, tag, file });
	return errorResponse(503, 'Service temporarily unavailable');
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
openapi.get(`${API_PREFIX}/health`, Health);
openapi.get(`${API_PREFIX}/releases`, ReleaseCatalog);
openapi.get(`${API_PREFIX}/downloads/:tag/:file`, DownloadAsset);
openapi.get(`${admin}/status`, AdminStatus);
openapi.get(`${admin}/stats`, AdminStats);
openapi.post(`${admin}/sync`, AdminSync);

for (const path of [admin, `${admin}/`, `${admin}/status`, `${admin}/stats`]) {
	app.all(path, () => methodNotAllowed('GET, HEAD'));
}
app.all(`${admin}/sync`, () => methodNotAllowed('POST'));
