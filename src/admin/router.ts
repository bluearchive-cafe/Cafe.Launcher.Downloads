import { useEffect, useState } from 'preact/hooks';
import type { StatsOrder, StatsSort, StatsTable } from '../contracts';
import type { Metric } from './format';

export type View = 'traffic' | 'releases' | 'sync';

export interface TrafficRoute {
	view: 'traffic';
	days: number;
	tag?: string;
	file?: string;
	table: StatsTable;
	page: number;
	sort?: StatsSort;
	order: StatsOrder;
	metric: Metric;
}

export interface ReleasesRoute {
	view: 'releases';
	q?: string;
}

export interface SyncRoute {
	view: 'sync';
}

export type Route = TrafficRoute | ReleasesRoute | SyncRoute;

const fileSorts = new Set<string>(['downloads', 'declaredResponseBytes', 'tag', 'file']);
const requestSorts = new Set<string>([
	'day', 'requests', 'declaredResponseBytes', 'handlerMs', 'status', 'tag', 'file', 'route', 'method', 'source',
]);
const metrics = new Set<string>(['requests', 'downloads', 'bytes', 'errors']);

function text(value: string | null, max: number): string | undefined {
	const result = value?.trim();
	return result ? result.slice(0, max) : undefined;
}

export function defaultTrafficRoute(): TrafficRoute {
	return { view: 'traffic', days: 30, table: 'files', page: 1, order: 'desc', metric: 'requests' };
}

export function parseRoute(hash: string): Route {
	const raw = hash.replace(/^#/, '');
	const [path, query = ''] = raw.split('?');
	const params = new URLSearchParams(query);
	const view = path.replace(/^\/+/, '');
	if (view === 'releases') return { view: 'releases', q: text(params.get('q'), 200) };
	if (view === 'sync') return { view: 'sync' };

	const table: StatsTable = params.get('table') === 'requests' ? 'requests' : 'files';
	const days = Number(params.get('days'));
	const page = Number(params.get('page'));
	const order: StatsOrder = params.get('order') === 'asc' ? 'asc' : 'desc';
	const metric = params.get('metric');
	const requestedSort = params.get('sort');
	const sort = requestedSort && (table === 'files' ? fileSorts : requestSorts).has(requestedSort)
		? requestedSort as StatsSort
		: undefined;
	return {
		view: 'traffic',
		days: Number.isInteger(days) && days >= 1 && days <= 90 ? days : 30,
		tag: text(params.get('tag'), 100),
		file: text(params.get('file'), 200),
		table,
		page: Number.isInteger(page) && page >= 1 ? page : 1,
		sort,
		order,
		metric: metric && metrics.has(metric) ? metric as Metric : 'requests',
	};
}

export function routeHash(route: Route): string {
	if (route.view === 'releases') {
		const query = route.q ? `?q=${encodeURIComponent(route.q)}` : '';
		return `#/releases${query}`;
	}
	if (route.view === 'sync') return '#/sync';
	const params = new URLSearchParams({
		days: String(route.days),
		table: route.table,
	});
	if (route.tag) params.set('tag', route.tag);
	if (route.file) params.set('file', route.file);
	if (route.page > 1) params.set('page', String(route.page));
	if (route.sort) params.set('sort', route.sort);
	if (route.order !== 'desc') params.set('order', route.order);
	if (route.metric !== 'requests') params.set('metric', route.metric);
	return `#/traffic?${params}`;
}

export function useRoute(): [Route, (next: Route, replace?: boolean) => void] {
	const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));

	useEffect(() => {
		const normalized = routeHash(parseRoute(window.location.hash));
		if (window.location.hash !== normalized) window.history.replaceState(null, '', normalized);
		const onHashChange = () => setRoute(parseRoute(window.location.hash));
		window.addEventListener('hashchange', onHashChange);
		return () => window.removeEventListener('hashchange', onHashChange);
	}, []);

	function navigate(next: Route, replace = false) {
		const hash = routeHash(next);
		if (replace) {
			window.history.replaceState(null, '', hash);
			setRoute(next);
			return;
		}
		if (window.location.hash === hash) {
			setRoute(next);
			return;
		}
		window.location.hash = hash;
	}

	return [route, navigate];
}
