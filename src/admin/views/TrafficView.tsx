import { RefreshCw } from 'lucide-static';
import { useEffect, useState } from 'preact/hooks';
import type { StatsOrder, StatsResponse, StatsSort } from '../../contracts';
import {
	ApiError, api, apiCsv, errorMessage, exportPath, statsPath,
} from '../api';
import type { Metric } from '../format';
import type { Route, TrafficRoute } from '../router';
import { ChartPanel } from '../components/ChartPanel';
import { DataTable } from '../components/DataTable';
import { Filters } from '../components/Filters';
import { Icon } from '../components/Icon';
import { Metrics } from '../components/Metrics';
import { Notice } from '../components/Notice';
import { PeriodPicker } from '../components/PeriodPicker';
import type { Tone } from '../types';

export function TrafficView({ token, timeZone, route, navigate, onUnauthorized }: {
	token: string;
	timeZone: string;
	route: TrafficRoute;
	navigate: (next: Route, replace?: boolean) => void;
	onUnauthorized: () => void;
}) {
	const [data, setData] = useState<StatsResponse | null>(null);
	const [loading, setLoading] = useState(false);
	const [notice, setNotice] = useState<{ text: string; tone: Tone }>({ text: '', tone: '' });
	const [refreshKey, setRefreshKey] = useState(0);
	const [exporting, setExporting] = useState(false);
	const [knownTags, setKnownTags] = useState<Set<string>>(new Set());

	useEffect(() => {
		const controller = new AbortController();
		setLoading(true);
		api<StatsResponse>(statsPath(route, timeZone), token, { signal: controller.signal })
			.then((result) => {
				setData(result);
				setNotice({ text: '', tone: '' });
				setKnownTags((previous) => {
					const next = new Set(previous);
					for (const item of result.rows.items) if (item.tag) next.add(item.tag);
					return next;
				});
			})
			.catch((error) => {
				if (error instanceof Error && error.name === 'AbortError') return;
				if (error instanceof ApiError && error.status === 401) {
					onUnauthorized();
					return;
				}
				setNotice({ text: errorMessage(error), tone: 'error' });
			})
			.finally(() => setLoading(false));
		return () => controller.abort();
	}, [
		token, timeZone, route.days, route.tag, route.file, route.table,
		route.page, route.sort, route.order, refreshKey,
	]);

	useEffect(() => {
		if (!data) return;
		const pageCount = Math.max(1, Math.ceil(data.rows.total / data.rows.limit));
		if (route.page > pageCount) navigate({ ...route, page: pageCount });
	}, [data?.rows.total, data?.rows.limit]);

	function update(patch: Partial<TrafficRoute>, replace = false) {
		navigate({ ...route, ...patch }, replace);
	}

	function sort(sortField: StatsSort, order: StatsOrder) {
		update({ sort: sortField, order, page: 1 });
	}

	async function exportCsv() {
		setExporting(true);
		setNotice({ text: '', tone: '' });
		try {
			const { blob, filename } = await apiCsv(exportPath(route, timeZone), token);
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.download = filename;
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 1_000);
			setNotice({ text: '导出已开始。', tone: '' });
		} catch (error) {
			if (error instanceof ApiError && error.status === 401) onUnauthorized();
			else setNotice({ text: errorMessage(error), tone: 'error' });
		} finally {
			setExporting(false);
		}
	}

	const total = data?.rows.total ?? 0;
	const tags = [...knownTags].sort();

	return (
		<>
			<header class="page-header">
				<div>
					<h1>下载统计</h1>
					<p class="muted">
						{data
							? `${data.period.from} 至 ${data.period.through}（${data.timeZone}）`
							: `按 ${timeZone} 本地自然日汇总下载镜像的请求、流量与错误。`}
					</p>
				</div>
				<div class="actions">
					<PeriodPicker days={route.days} onChange={(days) => update({ days, page: 1 })} />
					<button
						type="button"
						class="primary icon-label"
						disabled={loading}
						onClick={() => setRefreshKey((value) => value + 1)}
					>
						<Icon svg={RefreshCw} />{loading ? '读取中…' : '更新数据'}
					</button>
					<button type="button" disabled={!total || exporting} onClick={exportCsv}>
						{exporting ? '导出中…' : '导出 CSV'}
					</button>
				</div>
			</header>
			<Notice text={notice.text} tone={notice.tone} />
			<section id="traffic" aria-busy={loading}>
				<Metrics data={data} />
				<ChartPanel
					data={data}
					metric={route.metric}
					onMetric={(metric: Metric) => update({ metric })}
					timeZone={timeZone}
				/>
				<div class="panel data-panel">
					<div class="tabs" role="group" aria-label="统计表格">
						<button
							type="button"
							aria-pressed={route.table === 'files'}
							onClick={() => update({ table: 'files', page: 1, sort: undefined, order: 'desc' })}
						>
							文件统计
						</button>
						<button
							type="button"
							aria-pressed={route.table === 'requests'}
							onClick={() => update({ table: 'requests', page: 1, sort: undefined, order: 'desc' })}
						>
							请求明细
						</button>
					</div>
					<Filters
						tag={route.tag}
						file={route.file}
						tags={tags}
						onSubmit={(tag, file) => update({ tag, file, page: 1 })}
						onReset={() => update({ tag: undefined, file: undefined, page: 1 })}
					/>
					<DataTable
						data={data}
						page={route.page}
						loading={loading}
						onSort={sort}
						onPage={(page) => update({ page })}
					/>
					<p id="metric-note" class="muted footnote">
						{data ? '完整下载按 GET 200 计数。总响应流量包含 GET 200/206 的声明字节。' : ''}
					</p>
				</div>
			</section>
		</>
	);
}
