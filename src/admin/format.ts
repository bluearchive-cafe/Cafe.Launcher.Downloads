import type { StatsResponse } from '../contracts';

export type Metric = 'requests' | 'downloads' | 'bytes' | 'errors';

export const metricLabels: Record<Metric, string> = {
	requests: '请求量',
	downloads: '完整下载',
	bytes: '响应流量',
	errors: '错误请求',
};

const numberFormat = new Intl.NumberFormat('zh-CN');
const compactNumber = new Intl.NumberFormat('zh-CN', { notation: 'compact' });
const byteFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });

export function formatNumber(value: number): string {
	return numberFormat.format(value);
}

export function formatCompact(value: number): string {
	return compactNumber.format(value);
}

export function formatBytesParts(value: number): [string, string] {
	const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
	const unit = value > 0 ? Math.min(units.length - 1, Math.floor(Math.log2(value) / 10)) : 0;
	return [byteFormat.format(value / 1024 ** unit), units[unit]];
}

export function formatBytes(value: number): string {
	const [amount, unit] = formatBytesParts(value);
	return `${amount} ${unit}`;
}

export function formatMetric(metric: Metric, value: number): string {
	return metric === 'bytes' ? formatBytes(value) : formatNumber(value);
}

export function metricValue(row: StatsResponse['daily'][number], metric: Metric): number {
	switch (metric) {
		case 'downloads':
			return row.downloads;
		case 'bytes':
			return row.declaredResponseBytes;
		case 'errors':
			return row.rejectedOrFailedRequests;
		default:
			return row.requests;
	}
}

export function formatDateTime(value: string | undefined, timeZone: string): string {
	if (!value) return '—';
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return '—';
	return new Intl.DateTimeFormat('zh-CN', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
		hourCycle: 'h23',
	}).format(date);
}

export function formatDayAndMonth(day: string): string {
	return day.slice(5);
}
