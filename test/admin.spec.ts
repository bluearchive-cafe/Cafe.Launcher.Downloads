import { describe, expect, it } from 'vitest';
import { defaultTrafficRoute, parseRoute, routeHash } from '../src/admin/routeState';
import { formatBytes, formatMetric, metricValue } from '../src/admin/format';

describe('admin router', () => {
	it('parses defaults and clamps invalid values', () => {
		expect(parseRoute('')).toMatchObject(defaultTrafficRoute());
		expect(parseRoute('#/traffic?days=999&table=nope&page=0&order=sideways&metric=nope&sort=status'))
			.toMatchObject({ view: 'traffic', days: 30, table: 'files', page: 1, order: 'desc', metric: 'requests', sort: undefined });
	});

	it('round-trips filters, table, pagination, sort and metric', () => {
		const route = {
			view: 'traffic' as const,
			days: 7,
			tag: 'v1.2.3',
			file: 'setup',
			table: 'requests' as const,
			page: 3,
			sort: 'requests' as const,
			order: 'asc' as const,
			metric: 'downloads' as const,
		};
		expect(parseRoute(routeHash(route))).toEqual(route);
	});

	it('keeps release search in the hash', () => {
		const route = { view: 'releases' as const, q: 'v1.2.3 setup' };
		expect(parseRoute(routeHash(route))).toEqual(route);
	});

	it('rejects a sort that does not belong to the selected table', () => {
		const files = parseRoute('#/traffic?table=files&sort=status');
		const requests = parseRoute('#/traffic?table=requests&sort=status');
		if (files.view !== 'traffic' || requests.view !== 'traffic') throw new Error('unexpected route');
		expect(files.sort).toBeUndefined();
		expect(requests.sort).toBe('status');
	});
});

describe('admin formatting', () => {
	it('formats bytes and metrics', () => {
		expect(formatBytes(0)).toBe('0 B');
		expect(formatBytes(1536)).toBe('1.5 KiB');
		expect(formatMetric('bytes', 1536)).toBe('1.5 KiB');
		expect(formatMetric('requests', 1234)).toBe('1,234');
	});

	it('reads daily metric values', () => {
		const row = {
			day: '2026-11-26', requests: 10, downloads: 4,
			declaredResponseBytes: 2048, rejectedOrFailedRequests: 1, handlerMs: 50,
		};
		expect(metricValue(row, 'requests')).toBe(10);
		expect(metricValue(row, 'downloads')).toBe(4);
		expect(metricValue(row, 'bytes')).toBe(2048);
		expect(metricValue(row, 'errors')).toBe(1);
	});
});
