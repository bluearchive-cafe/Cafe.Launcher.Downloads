import { contentJson, OpenAPIRoute } from "chanfana";
import { z } from "zod";
import { ADMIN_PAGE } from "../adminPage";
import { json } from "../http";
import { STATUS_KEY, readJson } from "../releases";
import { readStatistics } from "../statistics";
import { synchronize } from "../sync";
import type { AppContext } from "../types";

export function adminPage(): Response {
	return new Response(ADMIN_PAGE, {
		headers: {
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "no-store",
			"Content-Security-Policy":
				"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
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
		return json((await readJson(c.env.RELEASES, STATUS_KEY)) ?? { state: "not_started" });
	}
}

export class AdminStats extends OpenAPIRoute {
	schema = {
		tags: ["Administration"],
		security: adminSecurity,
		summary: "Read 30-day download statistics",
		responses: {
			"200": {
				description: "Aggregated traffic statistics for the last 30 UTC days",
				content: {
					"application/json": { schema: z.record(z.string(), z.unknown()) },
				},
			},
			...adminErrors,
		},
	};

	async handle(c: AppContext) {
		return json(await readStatistics(c.env.STATS));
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
		const result = await synchronize(c.env);
		return json(
			result,
			result.locked ? 409 : result.errors.length ? 502 : 200,
		);
	}
}
