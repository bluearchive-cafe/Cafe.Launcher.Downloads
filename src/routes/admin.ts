import { contentJson, OpenAPIRoute } from "chanfana";
import { z } from "zod";
import { ADMIN_CLIENT } from "../adminClient";
import { ADMIN_PAGE } from "../adminPage";
import { ADMIN_STYLE } from "../adminStyle";
import { errorResponse, json } from "../http";
import { API_PREFIX, validTag } from "../releases";
import { readStatistics } from "../statistics";
import { readSyncHistory, readSyncStatus, synchronize } from "../sync";
import type { AppContext } from "../types";
import { catalogResponse, readCatalog } from "./releases";

const assets = API_PREFIX + "/admin/assets";
export const adminAssets = new Map([
	[assets + "/console.css", { type: "text/css; charset=utf-8", body: ADMIN_STYLE }],
	[assets + "/console.js", { type: "text/javascript; charset=utf-8", body: ADMIN_CLIENT }],
]);

export function adminPage(): Response {
	return new Response(ADMIN_PAGE, {
		headers: {
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "no-store",
			"Content-Security-Policy":
				"default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
			"X-Frame-Options": "DENY",
		},
	});
}

const adminSecurity = [{ adminBearer: [] }];
const adminErrors = {
	"400": { description: "Query parameters are not supported" },
	"401": { description: "Administrator credentials required" },
	"503": { description: "Service temporarily unavailable" },
};

const syncResult = z.object({
	startedAt: z.string(),
	finishedAt: z.string(),
	uploaded: z.number().int(),
	uploadedBytes: z.number().int(),
	ready: z.array(z.string()),
	pending: z.array(z.string()),
	errors: z.array(z.object({ tag: z.string(), message: z.string() })),
	locked: z.boolean(),
	metadataSource: z.string(),
});

const counters = z.object({
	requests: z.number().int(),
	declaredResponseBytes: z.number().int(),
	rejectedOrFailedRequests: z.number().int(),
});
const downloads = z.object({ downloads: z.number().int() });
const statsResult = z.object({
	window: z.string(),
	period: z.object({ from: z.iso.date(), through: z.iso.date(), days: z.number().int() }),
	filters: z.object({ tag: z.string().nullable(), file: z.string().nullable() }),
	byteMetric: z.string(),
	downloadMetric: z.string(),
	summary: counters,
	downloads: z.number().int(),
	daily: counters.extend({ day: z.iso.date(), ...downloads.shape }).array(),
	rows: z.object({
		day: z.iso.date(), route: z.string(), tag: z.string(), file: z.string(), method: z.string(), source: z.string(),
		status: z.number().int(), requests: z.number().int(), declaredResponseBytes: z.number().int(), handlerMs: z.number().int(),
	}).array(),
	rowLimit: z.number().int(),
	rowsTruncated: z.boolean(),
	fileDownloads: z.object({
		files: downloads.extend({ tag: z.string(), file: z.string(), declaredResponseBytes: z.number().int() }).array(),
		limit: z.number().int(),
		truncated: z.boolean(),
	}),
});

const statsQuery = z.strictObject({
	days: z.string().regex(/^(?:[1-9]|[1-8][0-9]|90)$/).optional()
		.describe("Number of UTC calendar days including today (1–90, defaults to 30)"),
	tag: z.string().max(100).refine(validTag).optional().describe("Exact release tag"),
	file: z.string().trim().min(1).max(200).regex(/^[\x20-\x7e]+$/).optional()
		.describe("Case-insensitive substring of the asset name"),
});

export class AdminStatus extends OpenAPIRoute {
	schema = {
		tags: ["Administration"],
		security: adminSecurity,
		summary: "Read the last synchronization status",
		responses: {
			"200": {
				description: "Last sync state, or not_started",
				...contentJson(z.union([syncResult, z.object({ state: z.literal("not_started") })])),
			},
			...adminErrors,
		},
	};

	async handle(c: AppContext) {
		return json(await readSyncStatus(c.env.RELEASES));
	}
}

export class AdminStats extends OpenAPIRoute {
	schema = {
		tags: ["Administration"],
		security: adminSecurity,
		summary: "Read download traffic and per-file statistics",
		request: { query: statsQuery },
		responses: {
			"200": {
				description: "Aggregated traffic, daily totals and capped detail tables for the selected UTC period",
				...contentJson(statsResult),
			},
			...adminErrors,
			"400": { description: "Invalid, repeated, or unsupported statistics filter" },
		},
	};

	async handle(c: AppContext) {
		const query = new URL(c.req.url).searchParams;
		const values = Object.fromEntries(query);
		const parsed = statsQuery.safeParse(values);
		if (!parsed.success || Object.keys(values).length !== query.size) {
			return errorResponse(400, "Invalid statistics filter");
		}
		const { days = "30", ...filters } = parsed.data;
		return json(await readStatistics(c.env.STATS, { days: Number(days), ...filters }));
	}
}

export class AdminCatalog extends OpenAPIRoute {
	schema = {
		tags: ["Administration"],
		security: adminSecurity,
		summary: "Read the verified release catalog with administrator credentials",
		responses: { ...adminErrors, "200": { description: "Verified release catalog", ...catalogResponse } },
	};

	async handle(c: AppContext) {
		return json(await readCatalog(c.env.RELEASES));
	}
}

export class AdminSyncHistory extends OpenAPIRoute {
	schema = {
		tags: ["Administration"],
		security: adminSecurity,
		summary: "Read recent synchronization runs and current lease state",
		responses: {
			...adminErrors,
			"200": {
				description: "Most recent completed batches first, with the active lease state",
				...contentJson(z.object({
					active: z.boolean(), limit: z.number().int(),
					runs: syncResult.extend({ trigger: z.enum(["manual", "scheduled", "unknown"]) }).array(),
				})),
			},
		},
	};

	async handle(c: AppContext) {
		return json(await readSyncHistory(c.env.RELEASES));
	}
}

export class AdminSync extends OpenAPIRoute {
	schema = {
		tags: ["Administration"],
		security: adminSecurity,
		summary: "Run one bounded synchronization batch",
		description:
			"Keeps the HTTP request connected until the bounded batch finishes. Large releases may need several batches.",
		responses: {
			"200": { description: "Batch finished", ...contentJson(syncResult) },
			"409": { description: "Another synchronization holds the lease", ...contentJson(syncResult) },
			"502": { description: "One or more release errors were reported", ...contentJson(syncResult) },
			...adminErrors,
		},
	};

	async handle(c: AppContext) {
		const result = await synchronize(c.env, "manual");
		return json(
			result,
			result.locked ? 409 : result.errors.length ? 502 : 200,
		);
	}
}
