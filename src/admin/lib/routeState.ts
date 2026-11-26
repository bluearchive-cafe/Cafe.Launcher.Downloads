import type { StatsOrder, StatsSort, StatsTable } from '../../contracts';
import type { Metric } from './format';

export interface TrafficState {
	days: number;
	table: StatsTable;
	page: number;
	sort?: StatsSort;
	order: StatsOrder;
	metric: Metric;
	tag?: string;
	file?: string;
}

const fileSorts = new Set<string>(['downloads', 'declaredResponseBytes', 'tag', 'file']);
const requestSorts = new Set<string>([
	'day', 'requests', 'declaredResponseBytes', 'handlerMs', 'status', 'tag', 'file', 'route', 'method', 'source',
]);
const metrics = new Set<string>(['requests', 'downloads', 'bytes', 'errors']);

function text(value: string | null, max: number): string | undefined {
	const result = value?.trim();
	return result ? result.slice(0, max) : undefined;
}

export function parseTrafficSearch(params: URLSearchParams): TrafficState {
	const table: StatsTable = params.get('table') === 'requests' ? 'requests' : 'files';
	const days = Number(params.get('days'));
	const page = Number(params.get('page'));
	const order: StatsOrder = params.get('order') === 'asc' ? 'asc' : 'desc';
	const metric = params.get('metric');
	const requestedSort = params.get('sort');
	const sort = requestedSort && (table === 'files' ? fileSorts : requestSorts).has(requestedSort)
		? requestedSort as StatsSort
		: undefined;
	const state: TrafficState = {
		days: Number.isInteger(days) && days >= 1 && days <= 90 ? days : 30,
		table,
		page: Number.isInteger(page) && page >= 1 ? page : 1,
		order,
		metric: metric && metrics.has(metric) ? metric as Metric : 'requests',
	};
	if (sort) state.sort = sort;
	const tag = text(params.get('tag'), 100);
	const file = text(params.get('file'), 200);
	if (tag) state.tag = tag;
	if (file) state.file = file;
	return state;
}

export function trafficSearch(state: TrafficState): URLSearchParams {
	const params = new URLSearchParams({
		days: String(state.days),
		table: state.table,
	});
	if (state.page > 1) params.set('page', String(state.page));
	if (state.sort) params.set('sort', state.sort);
	if (state.order !== 'desc') params.set('order', state.order);
	if (state.metric !== 'requests') params.set('metric', state.metric);
	if (state.tag) params.set('tag', state.tag);
	if (state.file) params.set('file', state.file);
	return params;
}

export function parseReleasesSearch(params: URLSearchParams): { q?: string } {
	const q = text(params.get('q'), 200);
	return q ? { q } : {};
}

export function releasesSearch(state: { q?: string }): URLSearchParams {
	const params = new URLSearchParams();
	if (state.q) params.set('q', state.q);
	return params;
}
