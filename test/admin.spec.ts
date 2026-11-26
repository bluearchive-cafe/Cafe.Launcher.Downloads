import { describe, expect, it } from 'vitest';
import { formatBytes, formatMetric, metricValue } from '../src/admin/lib/format';
import {
	parseReleasesSearch, parseTrafficSearch, releasesSearch, trafficSearch,
} from '../src/admin/lib/routeState';

describe('admin traffic state', () => {
	it('parses defaults and clamps invalid values', () => {
		expect(parseTrafficSearch(new URLSearchParams(''))).toEqual({
			days: 30,
			table: 'files',
			page: 1,
			order: 'desc',
			metric: 'requests',
		});
		const invalid = parseTrafficSearch(new URLSearchParams('days=999&table=nope&page=0&order=sideways&metric=nope&sort=status'));
		expect(invalid).toMatchObject({
			days: 30,
			table: 'files',
			page: 1,
			order: 'desc',
			metric: 'requests',
		});
		expect(invalid.sort).toBeUndefined();
	});

	it('round-trips filters, table, pagination, sort and metric', () => {
		const state = {
			days: 7,
			tag: 'v1.2.3',
			file: 'setup',
			table: 'requests' as const,
			page: 3,
			sort: 'requests' as const,
			order: 'asc' as const,
			metric: 'downloads' as const,
		};
		expect(parseTrafficSearch(trafficSearch(state))).toEqual(state);
	});

	it('keeps release search', () => {
		const search = { q: 'v1.2.3 setup' };
		expect(parseReleasesSearch(releasesSearch(search))).toEqual(search);
	});

	it('rejects a sort that does not belong to the selected table', () => {
		const files = parseTrafficSearch(new URLSearchParams('table=files&sort=status'));
		const requests = parseTrafficSearch(new URLSearchParams('table=requests&sort=status'));
		expect(files.sort).toBeUndefined();
		expect(requests.sort).toBe('status');
	});

	it('trims and truncates text filters', () => {
		const file = 'x'.repeat(250);
		const state = parseTrafficSearch(new URLSearchParams({ tag: ' v1.2.3 ', file }));
		expect(state.tag).toBe('v1.2.3');
		expect(state.file).toHaveLength(200);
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
