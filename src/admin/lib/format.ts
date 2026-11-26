import type { StatsResponse } from '../../contracts';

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
const percentFormat = new Intl.NumberFormat('zh-CN', {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

export const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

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

export function formatDateTime(
	value: string | undefined,
	zone: string,
	options: { seconds?: boolean; year?: boolean } = {},
): string {
	if (!value) return '—';
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return '—';
	return new Intl.DateTimeFormat('zh-CN', {
		timeZone: zone,
		year: options.year === false ? undefined : 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: options.seconds ? '2-digit' : undefined,
		hourCycle: 'h23',
	}).format(date);
}

export function formatShortDateTime(value: string | undefined, zone: string): string {
	if (!value) return '—';
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return '—';
	return new Intl.DateTimeFormat('zh-CN', {
		timeZone: zone,
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	}).format(date);
}

export function formatRelative(value: string | undefined, now = Date.now()): string {
	if (!value) return '—';
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return '—';
	const seconds = Math.max(0, Math.round((now - date.getTime()) / 1000));
	if (seconds < 60) return '刚刚';
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes} 分钟前`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours} 小时前`;
	const days = Math.floor(hours / 24);
	if (days < 30) return `${days} 天前`;
	return `${Math.floor(days / 30)} 个月前`;
}

export function formatDuration(milliseconds: number): string {
	if (!Number.isFinite(milliseconds) || milliseconds < 0) return '—';
	if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`;
	const seconds = milliseconds / 1000;
	if (seconds < 60) return `${seconds.toFixed(1)} s`;
	const minutes = Math.floor(seconds / 60);
	const rest = Math.round(seconds % 60);
	return `${minutes} 分 ${rest} 秒`;
}

export function runDuration(startedAt: string, finishedAt: string): string {
	const start = new Date(startedAt).getTime();
	const end = new Date(finishedAt).getTime();
	if (Number.isNaN(start) || Number.isNaN(end)) return '—';
	return formatDuration(end - start);
}

export function formatPercent(value: number, digits = 2): string {
	if (!Number.isFinite(value)) return '—';
	return `${value.toFixed(digits)}%`;
}

export function formatErrorRate(errors: number, requests: number): number {
	return requests > 0 ? (errors / requests) * 100 : 0;
}

export function formatDayAndMonth(day: string): string {
	return day.slice(5);
}

export function formatFullDay(day: string): string {
	return day;
}

export function truncateMiddle(value: string, head = 10, tail = 8): string {
	if (value.length <= head + tail + 1) return value;
	return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function percentChange(current: number, previous: number): number | null {
	if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
	return ((current - previous) / previous) * 100;
}

export function formatDelta(value: number | null): string {
	if (value === null) return '—';
	const sign = value > 0 ? '+' : '';
	return `${sign}${value.toFixed(1)}%`;
}
