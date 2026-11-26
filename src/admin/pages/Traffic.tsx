import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
	Activity, Clock3, Download, HardDrive, Loader2, RefreshCw, Search, TriangleAlert, X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { CatalogResponse, StatsOrder, StatsResponse, StatsSort } from '../../contracts';
import { Pagination, PeriodPicker, SimpleStat, SortHeader, TrendChart } from '../components/data';
import { PageHeader } from '../components/shell';
import { useToast } from '../components/toast';
import {
	Alert, Button, Card, EmptyState, Input, Select, Skeleton, Table, TableBody,
	TableCell, TableHead, TableHeader, TableRow,
} from '../components/ui';
import { api, apiCsv, errorMessage, exportPath, PAGE_SIZE, statsPath, type StatsParams } from '../lib/api';
import { formatBytes, formatErrorRate, formatNumber, formatPercent, timeZone } from '../lib/format';
import { parseTrafficSearch, trafficSearch, type TrafficState } from '../lib/routeState';
import { cn } from '../lib/utils';

function HttpBadge({ status }: { status: number }) {
	const family = Math.floor(status / 100);
	return (
		<span
			className={cn(
				'inline-flex min-w-[3.2ch] justify-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium tabular',
				family === 2 && 'border-green-200 bg-green-50 text-success',
				family === 3 && 'border-line bg-neutral-50 text-muted',
				family === 4 && 'border-amber-200 bg-amber-50 text-warning',
				family === 5 && 'border-red-200 bg-red-50 text-danger',
			)}
		>
			{status}
		</span>
	);
}

export function Traffic({ token }: { token: string }) {
	const [searchParams, setSearchParams] = useSearchParams();
	const toast = useToast();
	const [exporting, setExporting] = useState(false);
	const state = parseTrafficSearch(searchParams);
	const { days, table, page, order, metric, tag, file } = state;
	const [fileValue, setFileValue] = useState(file ?? '');
	const [tagValue, setTagValue] = useState(tag ?? '');

	const statsParams: StatsParams = {
		days,
		tz: timeZone,
		table,
		limit: PAGE_SIZE,
		offset: (page - 1) * PAGE_SIZE,
		sort: state.sort,
		order,
		tag,
		file,
	};

	const statsQuery = useQuery({
		queryKey: ['stats', statsParams],
		queryFn: () => api<StatsResponse>(statsPath(statsParams), token),
		placeholderData: keepPreviousData,
	});
	const releasesQuery = useQuery({
		queryKey: ['releases'],
		queryFn: () => api<CatalogResponse>('/releases', token),
	});
	const data = statsQuery.data;
	const activeSort = data?.rows.sort ?? state.sort;
	const activeOrder = data?.rows.order ?? order;
	const pageCount = data ? Math.max(1, Math.ceil(data.rows.total / PAGE_SIZE)) : 1;

	useEffect(() => {
		setFileValue(file ?? '');
		setTagValue(tag ?? '');
	}, [file, tag]);

	useEffect(() => {
		if (!data || page <= pageCount) return;
		setSearchParams(trafficSearch({ ...state, page: pageCount }), { replace: true });
	}, [data, page, pageCount, setSearchParams, state]);

	function update(patch: Partial<TrafficState>, resetPage = true) {
		const next = { ...state, ...patch };
		if (resetPage && patch.page === undefined) next.page = 1;
		setSearchParams(trafficSearch(next), { replace: true });
	}

	function sortBy(field: string) {
		const textField = ['day', 'file', 'tag', 'route', 'method', 'source'].includes(field);
		const nextOrder: StatsOrder = activeSort === field
			? (activeOrder === 'asc' ? 'desc' : 'asc')
			: (textField ? 'asc' : 'desc');
		update({ sort: field as StatsSort, order: nextOrder });
	}

	function ariaSort(field: string): 'ascending' | 'descending' | 'none' {
		if (activeSort !== field) return 'none';
		return activeOrder === 'asc' ? 'ascending' : 'descending';
	}

	function applyFilters(event: FormEvent) {
		event.preventDefault();
		update({
			file: fileValue.trim() || undefined,
			tag: tagValue || undefined,
		});
	}

	function clearFilters() {
		setFileValue('');
		setTagValue('');
		update({ file: undefined, tag: undefined });
	}

	async function handleExport() {
		setExporting(true);
		try {
			const { blob, filename } = await apiCsv(exportPath(statsParams), token);
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.download = filename;
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 1_000);
			toast.success('导出已开始', filename);
		} catch (error) {
			toast.error('导出失败', errorMessage(error));
		} finally {
			setExporting(false);
		}
	}

	const tags = [...new Set([
		...(releasesQuery.data?.releases.map((release) => release.tag) ?? []),
		...(data?.rows.items.map((row) => row.tag).filter(Boolean) ?? []),
	])].sort();
	const errorRate = data ? formatErrorRate(data.summary.rejectedOrFailedRequests, data.summary.requests) : 0;
	const busy = statsQuery.isFetching;

	return (
		<div className="animate-fade-in">
			<PageHeader
				title="流量"
				description={data
					? `${data.period.from} 至 ${data.period.through} · 按 ${timeZone} 本地自然日聚合`
					: `按 ${timeZone} 本地自然日聚合下载镜像的请求、流量与错误。`}
				actions={(
					<>
						<PeriodPicker days={days} onChange={(value) => update({ days: value })} />
						<Button
							variant="secondary"
							size="sm"
							onClick={() => {
								void statsQuery.refetch();
								void releasesQuery.refetch();
							}}
							disabled={busy}
						>
							<RefreshCw className={cn('size-3.5', busy && 'animate-spin')} />
							刷新
						</Button>
						<Button
							variant="primary"
							size="sm"
							onClick={handleExport}
							disabled={!data?.rows.total || exporting}
						>
							{exporting ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
							{exporting ? '导出中…' : '导出 CSV'}
						</Button>
					</>
				)}
			/>

			{statsQuery.error && (
				<Alert
					tone="danger"
					title="无法读取统计数据"
					className="mb-4"
					action={(
						<Button variant="secondary" size="sm" onClick={() => void statsQuery.refetch()}>
							重试
						</Button>
					)}
				>
					{errorMessage(statsQuery.error)}
				</Alert>
			)}

			<section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" aria-label="统计指标">
				{statsQuery.isLoading ? (
					Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="h-[104px]" />)
				) : data ? (
					<>
						<SimpleStat label="请求量" value={formatNumber(data.summary.requests)} icon={Activity} hint="所选周期内全部请求" />
						<SimpleStat label="完整下载" value={formatNumber(data.downloads)} icon={Download} hint="GET 200 完整文件响应" />
						<SimpleStat label="响应流量" value={formatBytes(data.summary.declaredResponseBytes)} icon={HardDrive} hint="GET 200/206 声明字节" />
						<SimpleStat label="错误请求" value={formatNumber(data.summary.rejectedOrFailedRequests)} icon={TriangleAlert} hint={`错误率 ${formatPercent(errorRate)}`} />
						<SimpleStat label="平均处理耗时" value={formatNumber(data.summary.averageHandlerMs)} unit="ms" icon={Clock3} hint="按请求数加权平均" />
					</>
				) : null}
			</section>

			<section className="mt-3" aria-label="每日趋势">
				{statsQuery.isLoading ? (
					<Card className="p-5">
						<Skeleton className="h-5 w-32" />
						<Skeleton className="mt-2 h-3 w-48" />
						<Skeleton className="mt-6 h-[280px] w-full" />
					</Card>
				) : data ? (
					<TrendChart
						title="每日趋势"
						subtitle={`${data.period.from} 至 ${data.period.through} · ${timeZone}`}
						daily={data.daily}
						dataSince={data.dataSince}
						metric={metric}
						onMetric={(value) => update({ metric: value }, false)}
						timeZone={timeZone}
					/>
				) : null}
			</section>

			<Card className="mt-3 overflow-hidden">
				<div className="flex flex-wrap items-center gap-4 border-b border-line px-4">
					{(['files', 'requests'] as const).map((kind) => (
						<button
							key={kind}
							type="button"
							aria-pressed={table === kind}
							onClick={() => update({ table: kind, sort: undefined })}
							className={cn(
								'-mb-px border-b-2 px-0 py-3 text-sm font-medium transition-colors',
								table === kind ? 'border-ink text-ink' : 'border-transparent text-muted hover:text-ink',
							)}
						>
							{kind === 'files' ? '文件统计' : '请求明细'}
						</button>
					))}
					<span className="ml-auto text-[11px] text-muted">
						{data ? `${formatNumber(data.rows.total)} 条记录` : ''}
					</span>
				</div>

				<form className="flex flex-col gap-2 border-b border-line p-4 sm:flex-row sm:items-end" onSubmit={applyFilters}>
					<label className="grid flex-1 gap-1 text-[11px] font-medium text-muted">
						文件名
						<Input
							placeholder="文件名关键词"
							maxLength={200}
							value={fileValue}
							className="h-8 text-xs"
							onInput={(event) => setFileValue(event.currentTarget.value)}
						/>
					</label>
					<label className="grid gap-1 text-[11px] font-medium text-muted sm:w-44">
						版本
						<Select
							value={tagValue}
							className="h-8 text-xs"
							onChange={(event) => setTagValue(event.currentTarget.value)}
						>
							<option value="">全部版本</option>
							{tags.map((value) => <option key={value} value={value}>{value}</option>)}
						</Select>
					</label>
					<div className="flex items-center gap-1.5">
						<Button type="submit" variant="secondary" size="sm">
							<Search className="size-3.5" />
							查询
						</Button>
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={clearFilters}
							disabled={!file && !tag}
						>
							<X className="size-3.5" />
							清除
						</Button>
					</div>
				</form>

				{statsQuery.isLoading ? (
					<div className="grid gap-2 p-4">
						<Skeleton className="h-9 w-full" />
						{Array.from({ length: 7 }).map((_, index) => <Skeleton key={index} className="h-10 w-full" />)}
					</div>
				) : !data?.rows.total ? (
					<EmptyState
						icon={Search}
						title="没有匹配的记录"
						description={data ? '调整文件名或版本筛选，或清除筛选后再试。' : '等待统计数据。'}
						action={(
							<Button variant="secondary" size="sm" onClick={clearFilters}>
								清除筛选
							</Button>
						)}
					/>
				) : (
					<>
						<div className="overflow-x-auto scrollbar-thin">
							<Table className={cn(table === 'requests' ? 'min-w-[1040px]' : 'min-w-[680px]')}>
								<caption className="sr-only">{table === 'files' ? '按文件统计' : '请求明细'}</caption>
								<TableHeader>
									<TableRow className="hover:bg-transparent">
										{table === 'files' ? (
											<>
												<TableHead className="w-[45%]" aria-sort={ariaSort('file')}>
													<SortHeader label="文件名" field="file" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
												<TableHead aria-sort={ariaSort('tag')}>
													<SortHeader label="版本" field="tag" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
												<TableHead className="text-right" aria-sort={ariaSort('downloads')}>
													<SortHeader label="完整下载" field="downloads" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
												<TableHead className="text-right" aria-sort={ariaSort('declaredResponseBytes')}>
													<SortHeader label="下载流量" field="declaredResponseBytes" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
											</>
										) : (
											<>
												<TableHead aria-sort={ariaSort('day')}>
													<SortHeader label="日期" field="day" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
												<TableHead aria-sort={ariaSort('file')}>
													<SortHeader label="文件名" field="file" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
												<TableHead className="text-center" aria-sort={ariaSort('status')}>
													<SortHeader label="HTTP" field="status" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
												<TableHead className="text-right" aria-sort={ariaSort('requests')}>
													<SortHeader label="请求量" field="requests" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
												<TableHead className="text-right" aria-sort={ariaSort('declaredResponseBytes')}>
													<SortHeader label="响应流量" field="declaredResponseBytes" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
												<TableHead className="text-right" aria-sort={ariaSort('handlerMs')}>
													<SortHeader label="耗时" field="handlerMs" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
												<TableHead aria-sort={ariaSort('route')}>
													<SortHeader label="路由" field="route" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
												<TableHead aria-sort={ariaSort('tag')}>
													<SortHeader label="版本" field="tag" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
												<TableHead aria-sort={ariaSort('method')}>
													<SortHeader label="方法" field="method" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
												<TableHead aria-sort={ariaSort('source')}>
													<SortHeader label="来源" field="source" sort={activeSort} order={activeOrder} onSort={sortBy} />
												</TableHead>
											</>
										)}
									</TableRow>
								</TableHeader>
								<TableBody>
									{data.table === 'files' && data.rows.items.map((row) => (
										<TableRow key={`${row.tag}/${row.file}`}>
											<TableCell className="max-w-[460px] truncate font-mono text-[11px]" title={row.file}>{row.file}</TableCell>
											<TableCell className="text-xs text-muted">{row.tag || '—'}</TableCell>
											<TableCell className="text-right text-xs font-medium tabular">{formatNumber(row.downloads)}</TableCell>
											<TableCell className="text-right text-xs text-muted tabular">{formatBytes(row.declaredResponseBytes)}</TableCell>
										</TableRow>
									))}
									{data.table === 'requests' && data.rows.items.map((row) => (
										<TableRow key={`${row.day}/${row.route}/${row.tag}/${row.file}/${row.method}/${row.source}/${row.status}`}>
											<TableCell className="text-xs text-muted tabular">{row.day}</TableCell>
											<TableCell className="max-w-[280px] truncate font-mono text-[11px]" title={row.file}>{row.file || '—'}</TableCell>
											<TableCell className="text-center"><HttpBadge status={row.status} /></TableCell>
											<TableCell className="text-right text-xs font-medium tabular">{formatNumber(row.requests)}</TableCell>
											<TableCell className="text-right text-xs text-muted tabular">{formatBytes(row.declaredResponseBytes)}</TableCell>
											<TableCell className="text-right text-xs text-muted tabular">{formatNumber(row.handlerMs)} ms</TableCell>
											<TableCell className="text-xs text-muted">{row.route}</TableCell>
											<TableCell className="text-xs text-muted">{row.tag || '—'}</TableCell>
											<TableCell className="text-xs text-muted">{row.method}</TableCell>
											<TableCell className="text-xs text-muted">{row.source}</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</div>
						<Pagination
							total={data.rows.total}
							limit={PAGE_SIZE}
							offset={(page - 1) * PAGE_SIZE}
							onPage={(nextPage) => update({ page: nextPage }, false)}
						/>
					</>
				)}
			</Card>

			<p className="mt-4 text-[11px] text-muted">
				完整下载按 GET 200 计数；总响应流量包含 GET 200/206 的声明字节。文件表排除 429。筛选作用于全部统计结果。
			</p>
		</div>
	);
}
