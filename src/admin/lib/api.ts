import type { StatsOrder, StatsSort, StatsTable } from '../../contracts';

export const PAGE_SIZE = 20;
const prefix = '/v1/admin';

export class ApiError extends Error {
	status: number;
	code: string;
	details?: unknown;

	constructor(status: number, code: string, message: string, details?: unknown) {
		super(message);
		this.name = 'ApiError';
		this.status = status;
		this.code = code;
		this.details = details;
	}
}

interface ApiOptions {
	method?: string;
	signal?: AbortSignal;
	acceptStatuses?: number[];
}

function notifyUnauthorized() {
	try {
		window.dispatchEvent(new Event('cafe-admin-unauthorized'));
	} catch {
		// Non-browser test or worker context.
	}
}

async function responseError(response: Response): Promise<ApiError> {
	let body: { error?: { code?: string; message?: string; details?: unknown } } | null = null;
	try {
		body = await response.json();
	} catch {
		// Non-JSON proxy or platform error.
	}
	return new ApiError(
		response.status,
		body?.error?.code ?? 'http_error',
		body?.error?.message ?? `HTTP ${response.status}`,
		body?.error?.details,
	);
}

export async function api<T>(path: string, token: string, options: ApiOptions = {}): Promise<T> {
	const response = await fetch(prefix + path, {
		method: options.method ?? 'GET',
		signal: options.signal,
		cache: 'no-store',
		redirect: 'error',
		headers: { Authorization: `Bearer ${token}` },
	});
	if (!response.ok && !options.acceptStatuses?.includes(response.status)) {
		if (response.status === 401) notifyUnauthorized();
		throw await responseError(response);
	}
	return response.json() as Promise<T>;
}

export async function apiCsv(
	path: string,
	token: string,
	signal?: AbortSignal,
): Promise<{ blob: Blob; filename: string }> {
	const response = await fetch(prefix + path, {
		signal,
		cache: 'no-store',
		redirect: 'error',
		headers: { Authorization: `Bearer ${token}` },
	});
	if (!response.ok) {
		if (response.status === 401) notifyUnauthorized();
		throw await responseError(response);
	}
	const disposition = response.headers.get('Content-Disposition') ?? '';
	const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'stats.csv';
	return { blob: await response.blob(), filename };
}

export interface StatsParams {
	days: number;
	tz: string;
	table: StatsTable;
	limit: number;
	offset: number;
	sort?: StatsSort;
	order: StatsOrder;
	tag?: string;
	file?: string;
}

function statsQuery(params: StatsParams, paged: boolean): URLSearchParams {
	const query = new URLSearchParams({
		days: String(params.days),
		tz: params.tz,
		table: params.table,
		order: params.order,
	});
	if (params.tag) query.set('tag', params.tag);
	if (params.file) query.set('file', params.file);
	if (params.sort) query.set('sort', params.sort);
	if (paged) {
		query.set('limit', String(params.limit));
		query.set('offset', String(params.offset));
	}
	return query;
}

export function statsPath(params: StatsParams): string {
	return `/stats?${statsQuery(params, true).toString()}`;
}

export function exportPath(params: StatsParams): string {
	return `/stats/export?${statsQuery(params, false).toString()}`;
}

export function errorMessage(error: unknown): string {
	if (error instanceof ApiError) {
		switch (error.code) {
			case 'invalid_query':
				return '请检查筛选条件、时区与排序参数。';
			case 'unauthorized':
				return '管理员令牌无效，请重新连接。';
			case 'export_too_large': {
				const total = (error.details as { total?: number } | undefined)?.total;
				return typeof total === 'number'
					? `匹配 ${total.toLocaleString('zh-CN')} 行，超过 10,000 行导出上限，请缩小筛选范围。`
					: '匹配行数超过导出上限，请缩小筛选范围。';
			}
			case 'unavailable':
				return '服务暂时不可用，请稍后重试。';
			default:
				return error.message;
		}
	}
	if (error instanceof Error && error.name === 'AbortError') return '';
	return '无法连接管理接口，请稍后重试。';
}
