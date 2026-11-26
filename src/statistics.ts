import type { StatsOrder, StatsResponse, StatsSort, StatsTable } from './contracts';
import { readJson } from './releases';
import { localDateOf, localDayRanges } from './time';

export interface RequestMetric {
	route: string;
	tag: string;
	file: string;
	method: string;
	source: string;
	status: number;
	responseBytes: number;
	durationMs: number;
}

export interface StatisticsOptions {
	days: number;
	timeZone: string;
	tag?: string;
	file?: string;
	table: StatsTable;
	limit: number;
	offset: number;
	sort: StatsSort;
	order: StatsOrder;
	/** Test seam: defaults to Date.now(). */
	now?: number;
}

const RETENTION_DAYS = 92;
const CLEANUP_KEY = '_state/stats-cleanup.json';
const fullDownload = "t.route = 'download' AND t.method = 'GET' AND t.status = 200";
const excludeDashboard = "t.route NOT IN ('admin', 'admin_page')";

const requestSorts: Record<string, string> = {
	day: 'days.day',
	requests: 'requests',
	declaredResponseBytes: 'declaredResponseBytes',
	handlerMs: 'handlerMs',
	status: 't.status',
	tag: 't.tag',
	file: 't.file',
	route: 't.route',
	method: 't.method',
	source: 't.source',
};

const fileSorts: Record<string, string> = {
	downloads: 'downloads',
	declaredResponseBytes: 'declaredResponseBytes',
	tag: 't.tag',
	file: 't.file',
};

export function isStatsSortAllowed(table: StatsTable, sort: string): boolean {
	return Object.hasOwn(table === 'files' ? fileSorts : requestSorts, sort);
}

export function defaultStatsSort(table: StatsTable): StatsSort {
	return table === 'files' ? 'downloads' : 'day';
}

interface DailySqlRow {
	day: string;
	requests: number;
	declaredResponseBytes: number;
	rejectedOrFailedRequests: number;
	downloads: number;
	handlerMs: number;
}

interface FileSqlRow {
	tag: string;
	file: string;
	downloads: number;
	declaredResponseBytes: number;
}

interface RequestSqlRow {
	day: string;
	route: string;
	tag: string;
	file: string;
	method: string;
	source: string;
	status: number;
	requests: number;
	declaredResponseBytes: number;
	handlerMs: number;
}

function filters(tag?: string, file?: string): { sql: string; bindings: string[] } {
	const clauses: string[] = [];
	const bindings: string[] = [];
	if (tag) {
		clauses.push('t.tag = ?');
		bindings.push(tag);
	}
	if (file) {
		clauses.push('instr(lower(t.file), lower(?)) > 0');
		bindings.push(file);
	}
	return { sql: clauses.length ? ` AND ${clauses.join(' AND ')}` : '', bindings };
}

// Atomic upsert avoids lost updates. Metrics contain no IPs, headers, query
// strings, user identifiers or per-user rows.
export async function recordRequest(db: D1Database, metric: RequestMetric): Promise<void> {
	const bucket = Math.floor(Date.now() / 900_000) * 900;
	await db.prepare(`
		INSERT INTO traffic_bucket
			(bucket, route, tag, file, method, source, status, requests, response_bytes, handler_ms)
		VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
		ON CONFLICT (bucket, route, tag, file, method, source, status) DO UPDATE SET
			requests = requests + 1,
			response_bytes = response_bytes + excluded.response_bytes,
			handler_ms = handler_ms + excluded.handler_ms
	`).bind(
		bucket, metric.route, metric.tag, metric.file,
		metric.method, metric.source, metric.status, metric.responseBytes, metric.durationMs,
	).run();
}

export async function readStatistics(db: D1Database, options: StatisticsOptions): Promise<StatsResponse> {
	const {
		days, timeZone, tag, file, table, limit, offset, sort, order,
	} = options;
	const now = options.now ?? Date.now();
	const ranges = localDayRanges(now, days, timeZone);
	const firstDay = ranges[0];
	const lastDay = ranges[ranges.length - 1];
	const cte = `WITH days(day, start, end) AS (VALUES ${
		ranges.map((range) => `('${range.day}', ${range.start}, ${range.end})`).join(', ')
	})`;
	const predicate = filters(tag, file);
	const orderDirection = order === 'asc' ? 'ASC' : 'DESC';

	const dailyQuery = db.prepare(`
		${cte}
		SELECT days.day,
			COALESCE(SUM(t.requests), 0) AS requests,
			COALESCE(SUM(t.response_bytes), 0) AS declaredResponseBytes,
			COALESCE(SUM(CASE WHEN t.status >= 400 THEN t.requests ELSE 0 END), 0) AS rejectedOrFailedRequests,
			COALESCE(SUM(CASE WHEN ${fullDownload} THEN t.requests ELSE 0 END), 0) AS downloads,
			COALESCE(SUM(t.handler_ms), 0) AS handlerMs
		FROM days
		JOIN traffic_bucket t ON t.bucket >= days.start AND t.bucket < days.end
		WHERE 1 = 1 AND ${excludeDashboard}${predicate.sql}
		GROUP BY days.day
		ORDER BY days.day
	`).bind(...predicate.bindings);

	const countQuery = table === 'files'
		? db.prepare(`
			SELECT COUNT(*) AS total FROM (
				SELECT 1
				FROM traffic_bucket t
				WHERE t.bucket >= ? AND t.bucket < ?
					AND t.route = 'download' AND t.status <> 429${predicate.sql}
				GROUP BY t.tag, t.file
			)
		`).bind(firstDay.start, lastDay.end, ...predicate.bindings)
		: db.prepare(`
			${cte}
			SELECT COUNT(*) AS total FROM (
				SELECT 1
				FROM days
				JOIN traffic_bucket t ON t.bucket >= days.start AND t.bucket < days.end
				WHERE 1 = 1 AND ${excludeDashboard}${predicate.sql}
				GROUP BY days.day, t.route, t.tag, t.file, t.method, t.source, t.status
			)
		`).bind(...predicate.bindings);

	const tableQuery = table === 'files'
		? db.prepare(`
			SELECT t.tag, t.file,
				COALESCE(SUM(CASE WHEN ${fullDownload} THEN t.requests ELSE 0 END), 0) AS downloads,
				COALESCE(SUM(CASE WHEN ${fullDownload} THEN t.response_bytes ELSE 0 END), 0) AS declaredResponseBytes
			FROM traffic_bucket t
			WHERE t.bucket >= ? AND t.bucket < ?
				AND t.route = 'download' AND t.status <> 429${predicate.sql}
			GROUP BY t.tag, t.file
			ORDER BY ${fileSorts[sort]} ${orderDirection}, t.tag ASC, t.file ASC
			LIMIT ? OFFSET ?
		`).bind(firstDay.start, lastDay.end, ...predicate.bindings, limit, offset)
		: db.prepare(`
			${cte}
			SELECT days.day, t.route, t.tag, t.file, t.method, t.source, t.status,
				COALESCE(SUM(t.requests), 0) AS requests,
				COALESCE(SUM(t.response_bytes), 0) AS declaredResponseBytes,
				COALESCE(SUM(t.handler_ms), 0) AS handlerMs
			FROM days
			JOIN traffic_bucket t ON t.bucket >= days.start AND t.bucket < days.end
			WHERE 1 = 1 AND ${excludeDashboard}${predicate.sql}
			GROUP BY days.day, t.route, t.tag, t.file, t.method, t.source, t.status
			ORDER BY ${requestSorts[sort]} ${orderDirection},
				days.day DESC, t.route ASC, t.tag ASC, t.file ASC, t.method ASC, t.source ASC, t.status ASC
			LIMIT ? OFFSET ?
		`).bind(...predicate.bindings, limit, offset);

	const [dailyResult, tableResult, countResult, firstResult] = await db.batch([
		dailyQuery, tableQuery, countQuery,
		db.prepare("SELECT MIN(bucket) AS first FROM traffic_bucket WHERE route NOT IN ('admin', 'admin_page')"),
	]);

	const byDay = new Map((dailyResult.results as unknown as DailySqlRow[]).map((row) => [row.day, row]));
	const daily = ranges.map((range) => {
		const row = byDay.get(range.day);
		return {
			day: range.day,
			requests: Number(row?.requests ?? 0),
			declaredResponseBytes: Number(row?.declaredResponseBytes ?? 0),
			rejectedOrFailedRequests: Number(row?.rejectedOrFailedRequests ?? 0),
			downloads: Number(row?.downloads ?? 0),
			handlerMs: Number(row?.handlerMs ?? 0),
		};
	});
	const totals = daily.reduce((accumulator, row) => ({
		requests: accumulator.requests + row.requests,
		declaredResponseBytes: accumulator.declaredResponseBytes + row.declaredResponseBytes,
		rejectedOrFailedRequests: accumulator.rejectedOrFailedRequests + row.rejectedOrFailedRequests,
		downloads: accumulator.downloads + row.downloads,
		handlerMs: accumulator.handlerMs + row.handlerMs,
	}), { requests: 0, declaredResponseBytes: 0, rejectedOrFailedRequests: 0, downloads: 0, handlerMs: 0 });

	const total = Number((countResult.results[0] as { total?: number } | undefined)?.total ?? 0);
	const firstBucket = (firstResult.results[0] as { first?: number | null } | undefined)?.first;
	const dataSince = typeof firstBucket === 'number' ? localDateOf(firstBucket * 1000, timeZone) : null;

	const base = {
		window: `${days} calendar days in ${timeZone} including today`,
		timeZone,
		period: { from: firstDay.day, through: lastDay.day, days },
		dataSince,
		filters: { tag: tag ?? null, file: file ?? null },
		byteMetric: 'Declared response bytes for GET 200/206; not confirmed delivered bytes or completed downloads',
		downloadMetric: 'Completed full-file GET 200 responses, including edge cache hits; Range 206, HEAD, conditional responses and failures are excluded',
		summary: {
			requests: totals.requests,
			declaredResponseBytes: totals.declaredResponseBytes,
			rejectedOrFailedRequests: totals.rejectedOrFailedRequests,
			averageHandlerMs: totals.requests ? Math.round(totals.handlerMs / totals.requests) : 0,
		},
		downloads: totals.downloads,
		daily,
	};

	if (table === 'files') {
		const items = (tableResult.results as unknown as FileSqlRow[]).map((row) => ({
			tag: row.tag,
			file: row.file,
			downloads: Number(row.downloads),
			declaredResponseBytes: Number(row.declaredResponseBytes),
		}));
		return {
			...base,
			table: 'files',
			rows: { total, limit, offset, sort, order, items },
		};
	}

	const items = (tableResult.results as unknown as RequestSqlRow[]).map((row) => ({
		day: row.day,
		route: row.route,
		tag: row.tag,
		file: row.file,
		method: row.method,
		source: row.source,
		status: Number(row.status),
		requests: Number(row.requests),
		declaredResponseBytes: Number(row.declaredResponseBytes),
		handlerMs: Number(row.handlerMs),
	}));
	return {
		...base,
		table: 'requests',
		rows: { total, limit, offset, sort, order, items },
	};
}

/** Deletes fine-grained buckets older than the retention window, once per UTC day. */
export async function cleanupStatistics(env: Env, now = Date.now()): Promise<void> {
	const day = new Date(now).toISOString().slice(0, 10);
	const marker = await readJson<{ day?: string }>(env.RELEASES, CLEANUP_KEY);
	if (marker?.day === day) return;
	const cutoff = Math.floor(now / 1000) - RETENTION_DAYS * 86_400;
	const result = await env.STATS.prepare('DELETE FROM traffic_bucket WHERE bucket < ?').bind(cutoff).run();
	await env.RELEASES.put(CLEANUP_KEY, JSON.stringify({
		day,
		cutoff,
		deleted: result.meta.changes ?? 0,
	}), { httpMetadata: { contentType: 'application/json' } });
}
