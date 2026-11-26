import { contentJson, OpenAPIRoute } from "chanfana";
import { z } from "zod";
import { ADMIN_CLIENT } from "../adminClient";
import { ADMIN_PAGE } from "../adminPage";
import { ADMIN_STYLE } from "../adminStyle";
import {
	adminErrorSchema, statsQuerySchema, statsResponseSchema, syncResultSchema,
	type StatsOrder, type StatsSort, type StatsTable,
} from "../contracts";
import { adminError, json } from "../http";
import { API_PREFIX } from "../releases";
import { defaultStatsSort, isStatsSortAllowed, readStatistics } from "../statistics";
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
	"400": { description: "Invalid request", ...contentJson(adminErrorSchema) },
	"401": { description: "Administrator credentials required", ...contentJson(adminErrorSchema) },
	"503": { description: "Service temporarily unavailable", ...contentJson(adminErrorSchema) },
};

interface ParsedStats {
	days: number;
	timeZone: string;
	tag?: string;
	file?: string;
	table: StatsTable;
	limit: number;
	offset: number;
	sort: StatsSort;
	order: StatsOrder;
}

function parseStatsQuery(c: AppContext): ParsedStats | Response {
	const query = new URL(c.req.url).searchParams;
	const values = Object.fromEntries(query);
	const parsed = statsQuerySchema.safeParse(values);
	if (!parsed.success || Object.keys(values).length !== query.size) {
		const field = parsed.success ? "query" : parsed.error.issues[0]?.path.join(".");
		return adminError(400, "invalid_query", "Invalid statistics filter", {}, field ? { field } : undefined);
	}
	const table = parsed.data.table ?? "files";
	const sort = parsed.data.sort ?? defaultStatsSort(table);
	if (!isStatsSortAllowed(table, sort)) {
		return adminError(400, "invalid_query", "Invalid sort field", {}, { field: "sort" });
	}
	return {
		days: Number(parsed.data.days ?? "30"),
		timeZone: parsed.data.tz ?? "UTC",
		tag: parsed.data.tag,
		file: parsed.data.file,
		table,
		limit: Number(parsed.data.limit ?? "20"),
		offset: Number(parsed.data.offset ?? "0"),
		sort,
		order: parsed.data.order ?? "desc",
	};
}

function csvCell(value: string | number): string {
	let text = String(value);
	if (/^[=+\-@]/.test(text)) text = `'${text}`;
	if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
	return text;
}

function csvResponse(rows: (string | number)[][], filename: string): Response {
	const body = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
	return new Response(body, {
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="${filename}"`,
			"Cache-Control": "no-store",
		},
	});
}

export class AdminStatus extends OpenAPIRoute {
	schema = {
		tags: ["Administration"],
		security: adminSecurity,
		summary: "Read the last synchronization status",
		responses: {
			"200": {
				description: "Last sync state, or not_started",
				...contentJson(z.union([syncResultSchema, z.object({ state: z.literal("not_started") })])),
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
		description: "Daily series, summary and one paginated table, aggregated by local calendar days in the requested IANA time zone.",
		request: { query: statsQuerySchema },
		responses: {
			"200": {
				description: "Aggregated traffic, daily totals and one paginated detail table for the selected local period",
				...contentJson(statsResponseSchema),
			},
			...adminErrors,
			"400": { description: "Invalid, repeated, or unsupported statistics filter", ...contentJson(adminErrorSchema) },
		},
	};

	async handle(c: AppContext) {
		const parsed = parseStatsQuery(c);
		if (parsed instanceof Response) return parsed;
		return json(await readStatistics(c.env.STATS, parsed));
	}
}

export class AdminStatsExport extends OpenAPIRoute {
	schema = {
		tags: ["Administration"],
		security: adminSecurity,
		summary: "Export filtered statistics as CSV",
		description: "Uses the same filters, time zone and sort as /stats; exports up to 10,000 rows without pagination.",
		request: { query: statsQuerySchema },
		responses: {
			...adminErrors,
			"200": {
				description: "CSV export of every row matching the filter",
				content: { "text/csv": { schema: z.string() } },
			},
			"400": {
				description: "Invalid filter, or more than 10,000 matching rows",
				...contentJson(adminErrorSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const parsed = parseStatsQuery(c);
		if (parsed instanceof Response) return parsed;
		const result = await readStatistics(c.env.STATS, { ...parsed, limit: 10_001, offset: 0 });
		if (result.rows.total > 10_000) {
			return adminError(400, "export_too_large", "Export exceeds 10,000 rows", {}, { total: result.rows.total });
		}
		const filename = `stats-${result.table}-${result.period.from}-${result.period.through}.csv`;
		if (result.table === "files") {
			return csvResponse([
				["tag", "file", "downloads", "declaredResponseBytes"],
				...result.rows.items.map((item) => [
					item.tag, item.file, item.downloads, item.declaredResponseBytes,
				]),
			], filename);
		}
		return csvResponse([
			["day", "route", "tag", "file", "method", "source", "status", "requests", "declaredResponseBytes", "handlerMs"],
			...result.rows.items.map((item) => [
				item.day, item.route, item.tag, item.file, item.method, item.source,
				item.status, item.requests, item.declaredResponseBytes, item.handlerMs,
			]),
		], filename);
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
					runs: syncResultSchema.extend({ trigger: z.enum(["manual", "scheduled", "unknown"]) }).array(),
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
			"200": { description: "Batch finished", ...contentJson(syncResultSchema) },
			"409": { description: "Another synchronization holds the lease", ...contentJson(syncResultSchema) },
			"502": { description: "One or more release errors were reported", ...contentJson(syncResultSchema) },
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
