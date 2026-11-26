import type { StatsResponse } from '../../contracts';
import { formatBytesParts, formatNumber } from '../format';

function Volume({ value }: { value?: number }) {
	if (value === undefined) return <>—</>;
	const [amount, unit] = formatBytesParts(value);
	return <>{amount}<span class="metric-unit"> {unit}</span></>;
}

function Count({ value }: { value?: number }) {
	return <>{value === undefined ? '—' : formatNumber(value)}</>;
}

export function Metrics({ data }: { data: StatsResponse | null }) {
	return (
		<dl class="panel metrics">
			<div><dt>请求量</dt><dd><Count value={data?.summary.requests} /></dd></div>
			<div><dt>完整下载</dt><dd><Count value={data?.downloads} /></dd></div>
			<div><dt>响应流量</dt><dd><Volume value={data?.summary.declaredResponseBytes} /></dd></div>
			<div><dt>错误请求</dt><dd><Count value={data?.summary.rejectedOrFailedRequests} /></dd></div>
			<div><dt>平均处理耗时</dt><dd><Count value={data?.summary.averageHandlerMs} /><span class="metric-unit"> ms</span></dd></div>
		</dl>
	);
}
