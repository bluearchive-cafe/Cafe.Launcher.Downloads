import { useQuery } from '@tanstack/react-query';
import {
	Activity, ArrowRight, Clock3, Download, HardDrive, Loader2, Package, Play, RefreshCw, TriangleAlert,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { CatalogResponse, StatsResponse, SyncHistory, SyncResult } from '../../contracts';
import { CopyButton, KpiCard, TrendChart } from '../components/data';
import { PageHeader } from '../components/shell';
import {
	Alert, Badge, Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle,
	EmptyState, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '../components/ui';
import { useSyncMutation } from '../hooks/useSyncMutation';
import { api, errorMessage, statsPath, type StatsParams } from '../lib/api';
import {
	formatBytes, formatDateTime, formatDelta, formatErrorRate, formatNumber, formatPercent,
	formatRelative, formatShortDateTime, percentChange, runDuration, timeZone, type Metric,
} from '../lib/format';
import { syncRunState, triggerLabels } from '../lib/status';
import { cn } from '../lib/utils';

const overviewParams: StatsParams = {
	days: 14,
	tz: timeZone,
	table: 'files',
	limit: 5,
	offset: 0,
	sort: 'downloads',
	order: 'desc',
};

function deltaTone(value: number | null, goodWhenDown = false): 'positive' | 'negative' | 'neutral' {
	if (value === null || value === 0) return 'neutral';
	const positive = goodWhenDown ? value < 0 : value > 0;
	return positive ? 'positive' : 'negative';
}

export function Overview({ token }: { token: string }) {
	const [metric, setMetric] = useState<Metric>('requests');

	const statsQuery = useQuery({
		queryKey: ['stats', overviewParams],
		queryFn: () => api<StatsResponse>(statsPath(overviewParams), token),
	});
	const releasesQuery = useQuery({
		queryKey: ['releases'],
		queryFn: () => api<CatalogResponse>('/releases', token),
	});
	const syncQuery = useQuery({
		queryKey: ['sync-history'],
		queryFn: () => api<SyncHistory>('/sync/history', token),
	});
	const statusQuery = useQuery({
		queryKey: ['status'],
		queryFn: () => api<SyncResult | { state: 'not_started' }>('/status', token),
	});
	const syncMutation = useSyncMutation(token);

	const data = statsQuery.data;
	const daily = data?.daily ?? [];
	const today = daily[daily.length - 1];
	const yesterday = daily[daily.length - 2];
	const latest = syncQuery.data?.runs[0];
	const syncing = syncMutation.isPending || Boolean(syncQuery.data?.active);
	const statusResult = statusQuery.data;
	const statusRun = statusResult && !('state' in statusResult) ? statusResult : undefined;
	const bannerErrors = statusRun?.errors.length ?? latest?.errors.length ?? 0;
	const bannerPending = statusRun?.pending.length ?? latest?.pending.length ?? 0;
	const bannerReady = statusRun?.ready.length ?? latest?.ready.length ?? 0;
	const bannerFinishedAt = statusRun?.finishedAt ?? latest?.finishedAt;
	const bannerError = statusRun?.errors[0] ?? latest?.errors[0];
	const runState = syncRunState(latest, syncing);
	const error = statsQuery.error ?? releasesQuery.error ?? syncQuery.error ?? statusQuery.error;

	const requestsDelta = percentChange(today?.requests ?? 0, yesterday?.requests ?? 0);
	const downloadsDelta = percentChange(today?.downloads ?? 0, yesterday?.downloads ?? 0);
	const bytesDelta = percentChange(today?.declaredResponseBytes ?? 0, yesterday?.declaredResponseBytes ?? 0);
	const errorRate = formatErrorRate(today?.rejectedOrFailedRequests ?? 0, today?.requests ?? 0);
	const previousErrorRate = formatErrorRate(
		yesterday?.rejectedOrFailedRequests ?? 0,
		yesterday?.requests ?? 0,
	);
	const errorRateDelta = errorRate - previousErrorRate;
	const lastSeven = daily.slice(-7);
	const spark = (read: (row: (typeof daily)[number]) => number) => lastSeven.map(read);

	const latestRelease = releasesQuery.data?.releases[0];
	const latestFile = latestRelease?.files.find((file) => file.name.includes('setup.exe')) ?? latestRelease?.files[0];
	const latestUrl = latestFile ? new URL(latestFile.url, window.location.origin).href : '';
	const releaseSize = latestRelease?.files.reduce((sum, file) => sum + file.size, 0) ?? 0;
	const topFiles = data?.table === 'files' ? data.rows.items : [];

	const bannerLoading = syncQuery.isLoading || statusQuery.isLoading;
	const hasBannerData = !bannerLoading && Boolean(latest || statusRun);
	const healthTone = bannerLoading || !hasBannerData ? 'neutral' : syncing ? 'warning' : bannerErrors ? 'danger' : bannerPending ? 'warning' : 'success';
	const healthTitle = bannerLoading
		? '正在读取同步状态'
		: !hasBannerData
			? '尚无同步记录'
			: syncing
				? '同步进行中'
				: bannerErrors
					? `最近一轮同步有 ${formatNumber(bannerErrors)} 项错误`
					: bannerPending
						? `有 ${formatNumber(bannerPending)} 个版本待处理`
						: '镜像运行正常';
	const healthDescription = bannerLoading
		? '请稍候，正在读取最近一次同步结果。'
		: !hasBannerData
			? '完成一次同步后，这里会显示镜像健康状态。'
			: syncing
				? '正在同步最新版本，完成后面板会自动刷新。'
				: bannerError
					? `${bannerError.tag || '同步批次'} · ${bannerError.message}`
					: bannerPending
						? `${formatRelative(bannerFinishedAt)} · 下一轮同步会继续处理待续传版本。`
						: `${formatRelative(bannerFinishedAt)} · ${formatNumber(bannerReady)} 个版本已就绪。`;
	const healthBadge = bannerLoading ? '读取中' : healthTone === 'success' ? '健康' : healthTone === 'warning' ? '注意' : healthTone === 'danger' ? '异常' : '无数据';
	const errorRateDeltaText = errorRateDelta === 0
		? '0.00 pp'
		: `${errorRateDelta > 0 ? '+' : ''}${errorRateDelta.toFixed(2)} pp`;

	function refreshAll() {
		void Promise.all([
			statsQuery.refetch(),
			releasesQuery.refetch(),
			syncQuery.refetch(),
			statusQuery.refetch(),
		]);
	}

	return (
		<div className="animate-fade-in">
			<PageHeader
				title="总览"
				description={`镜像健康、今日流量与最近同步 · 时区 ${timeZone}`}
				actions={(
					<>
						<Button variant="secondary" size="sm" onClick={refreshAll} disabled={statsQuery.isFetching}>
							<RefreshCw className={cn('size-3.5', statsQuery.isFetching && 'animate-spin')} />
							刷新
						</Button>
						<Button
							variant="primary"
							size="sm"
							disabled={syncing}
							onClick={() => syncMutation.mutate()}
						>
							{syncing ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
							{syncing ? '同步中…' : '立即同步'}
						</Button>
					</>
				)}
			/>

			{error && (
				<Alert
					tone="danger"
					title="无法读取面板数据"
					className="mb-4"
					action={(
						<Button variant="secondary" size="sm" onClick={refreshAll}>
							重试
						</Button>
					)}
				>
					{errorMessage(error)}
				</Alert>
			)}

			<Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
				<div className="flex min-w-0 items-start gap-3">
					<span
						className={cn(
							'mt-1.5 size-2 shrink-0 rounded-full',
							healthTone === 'success' && 'bg-success',
							healthTone === 'warning' && 'bg-warning',
							healthTone === 'danger' && 'bg-danger',
							healthTone === 'neutral' && 'bg-subtle',
							(syncing || bannerLoading) && 'animate-pulse',
						)}
						aria-hidden="true"
					/>
					<div className="min-w-0">
						<div className="flex flex-wrap items-center gap-2">
							<p className="text-sm font-medium">{healthTitle}</p>
							<Badge variant={healthTone === 'success' ? 'success' : healthTone === 'warning' ? 'warning' : healthTone === 'danger' ? 'danger' : 'neutral'}>
								{healthBadge}
							</Badge>
						</div>
						<p className="mt-0.5 truncate text-xs text-muted">{healthDescription}</p>
					</div>
				</div>
				<div className="flex shrink-0 items-center gap-3 pl-5 sm:pl-0">
					<div className="text-right">
						<p className="text-[10px] uppercase tracking-wider text-subtle">最近同步</p>
						<p className="text-xs font-medium tabular">{formatShortDateTime(bannerFinishedAt, timeZone)}</p>
					</div>
					<Link
						to="/sync"
						className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-ink"
					>
						查看
						<ArrowRight className="size-3" aria-hidden="true" />
					</Link>
				</div>
			</Card>

			<section className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="今日指标">
				{statsQuery.isLoading ? (
					Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-[118px]" />)
				) : (
					<>
						<KpiCard
							label="今日请求"
							value={formatNumber(today?.requests ?? 0)}
							delta={formatDelta(requestsDelta)}
							deltaTone={deltaTone(requestsDelta)}
							sparkValues={spark((row) => row.requests)}
							icon={Activity}
						/>
						<KpiCard
							label="完整下载"
							value={formatNumber(today?.downloads ?? 0)}
							delta={formatDelta(downloadsDelta)}
							deltaTone={deltaTone(downloadsDelta)}
							sparkValues={spark((row) => row.downloads)}
							icon={Download}
						/>
						<KpiCard
							label="今日流量"
							value={formatBytes(today?.declaredResponseBytes ?? 0)}
							delta={formatDelta(bytesDelta)}
							deltaTone={deltaTone(bytesDelta)}
							sparkValues={spark((row) => row.declaredResponseBytes)}
							icon={HardDrive}
						/>
						<KpiCard
							label="错误率"
							value={formatPercent(errorRate)}
							delta={errorRateDeltaText}
							deltaTone={deltaTone(errorRateDelta, true)}
							sparkValues={spark((row) => row.rejectedOrFailedRequests)}
							icon={TriangleAlert}
						/>
					</>
				)}
			</section>

			<section className="mt-3 grid gap-3 xl:grid-cols-12" aria-label="趋势与同步">
				<div className="xl:col-span-8">
					{statsQuery.isLoading ? (
						<Card className="p-5">
							<Skeleton className="h-5 w-32" />
							<Skeleton className="mt-2 h-3 w-48" />
							<Skeleton className="mt-6 h-[280px] w-full" />
						</Card>
					) : data ? (
						<TrendChart
							title="流量趋势"
							subtitle={`最近 ${data.period.days} 天 · ${timeZone}`}
							daily={data.daily}
							dataSince={data.dataSince}
							metric={metric}
							onMetric={setMetric}
							timeZone={timeZone}
							footer={(
								<Link
									to="/traffic?days=14&table=files"
									className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-ink"
								>
									查看流量明细
									<ArrowRight className="size-3" aria-hidden="true" />
								</Link>
							)}
						/>
					) : null}
				</div>
				<div className="xl:col-span-4">
					<Card className="flex h-full flex-col">
						<CardHeader className="pb-3">
							<div>
								<CardTitle>最近同步</CardTitle>
								<CardDescription className="mt-1">
									{syncQuery.isLoading
										? '读取中…'
										: latest
											? `${formatRelative(latest.finishedAt)} · ${triggerLabels[latest.trigger]}`
											: '尚无同步记录'}
								</CardDescription>
							</div>
							{syncQuery.isLoading
								? <Badge variant="outline" dot pulse>读取中</Badge>
								: <Badge variant={runState.variant} dot pulse={syncing}>{runState.label}</Badge>}
						</CardHeader>
						<CardContent className="flex-1 pt-0">
							{syncQuery.isLoading ? (
								<div className="grid gap-3">
									<Skeleton className="h-4 w-full" />
									<Skeleton className="h-4 w-3/4" />
									<Skeleton className="h-4 w-2/3" />
								</div>
							) : latest ? (
								<>
									<dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
										<div>
											<dt className="text-muted">耗时</dt>
											<dd className="mt-0.5 font-medium tabular">{runDuration(latest.startedAt, latest.finishedAt)}</dd>
										</div>
										<div>
											<dt className="text-muted">上传文件</dt>
											<dd className="mt-0.5 font-medium tabular">{formatNumber(latest.uploaded)} 个</dd>
										</div>
										<div>
											<dt className="text-muted">上传体积</dt>
											<dd className="mt-0.5 font-medium tabular">{formatBytes(latest.uploadedBytes)}</dd>
										</div>
										<div>
											<dt className="text-muted">待处理</dt>
											<dd className="mt-0.5 font-medium tabular">{formatNumber(latest.pending.length)} 个版本</dd>
										</div>
										<div>
											<dt className="text-muted">元数据来源</dt>
											<dd className="mt-0.5 font-medium">{latest.metadataSource || '—'}</dd>
										</div>
										<div>
											<dt className="text-muted">结束时间</dt>
											<dd className="mt-0.5 font-medium tabular">{formatDateTime(latest.finishedAt, timeZone, { year: false })}</dd>
										</div>
									</dl>
									{latest.errors.length > 0 && (
										<div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] leading-relaxed text-red-900">
											<p className="font-medium">同步错误</p>
											<ul className="mt-1 list-disc space-y-0.5 pl-4">
												{latest.errors.slice(0, 2).map((item) => (
													<li key={`${item.tag}/${item.message}`}>
														{item.tag || '同步批次'} · {item.message}
													</li>
												))}
											</ul>
										</div>
									)}
								</>
							) : (
								<EmptyState
									icon={Clock3}
									title="尚无同步记录"
									description="手动同步或等待下一次定时任务。"
									className="py-8"
								/>
							)}
						</CardContent>
						<CardFooter className="justify-end">
							<Link
								to="/sync"
								className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-ink"
							>
								查看同步记录
								<ArrowRight className="size-3" aria-hidden="true" />
							</Link>
						</CardFooter>
					</Card>
				</div>
			</section>

			<section className="mt-3 grid gap-3 lg:grid-cols-2" aria-label="版本与热门文件">
				<Card className="flex flex-col">
					<CardHeader className="pb-3">
						<div>
							<CardTitle>最新版本</CardTitle>
							<CardDescription className="mt-1">最近完成校验并镜像的版本</CardDescription>
						</div>
						<Link
							to="/releases"
							className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-ink"
						>
							查看版本目录
							<ArrowRight className="size-3" aria-hidden="true" />
						</Link>
					</CardHeader>
					<CardContent className="flex-1 pt-0">
						{releasesQuery.isLoading ? (
							<div className="grid gap-3">
								<Skeleton className="h-5 w-28" />
								<Skeleton className="h-4 w-48" />
								<Skeleton className="h-20 w-full" />
							</div>
						) : latestRelease ? (
							<>
								<div className="flex flex-wrap items-center gap-2">
									<span className="font-mono text-sm font-semibold">{latestRelease.tag}</span>
									<Badge variant={latestRelease.prerelease ? 'warning' : 'success'} dot>
										{latestRelease.prerelease ? '预发布版' : '稳定版'}
									</Badge>
								</div>
								<dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
									<div>
										<dt className="text-muted">发布</dt>
										<dd className="mt-0.5 font-medium tabular">{formatDateTime(latestRelease.publishedAt, timeZone, { year: false })}</dd>
									</div>
									<div>
										<dt className="text-muted">镜像</dt>
										<dd className="mt-0.5 font-medium tabular">{formatDateTime(latestRelease.mirroredAt, timeZone, { year: false })}</dd>
									</div>
									<div>
										<dt className="text-muted">文件</dt>
										<dd className="mt-0.5 font-medium tabular">{formatNumber(latestRelease.files.length)} 个</dd>
									</div>
									<div>
										<dt className="text-muted">总体积</dt>
										<dd className="mt-0.5 font-medium tabular">{formatBytes(releaseSize)}</dd>
									</div>
								</dl>
								<ul className="mt-3 grid gap-1.5 border-t border-line pt-3">
									{latestRelease.files.slice(0, 3).map((file) => (
										<li key={file.name} className="flex items-center justify-between gap-3 text-[11px]">
											<span className="truncate font-mono text-muted" title={file.name}>{file.name}</span>
											<span className="shrink-0 text-muted tabular">{formatBytes(file.size)}</span>
										</li>
									))}
								</ul>
							</>
						) : (
							<EmptyState icon={Package} title="暂无已校验的版本" description="同步完成后会显示在这里。" className="py-8" />
						)}
					</CardContent>
					<CardFooter className="justify-end gap-2">
						{latestUrl && (
							<CopyButton value={latestUrl} label="复制最新链接" toastLabel="已复制最新下载链接" showLabel />
						)}
					</CardFooter>
				</Card>

				<Card className="flex flex-col">
					<CardHeader className="pb-3">
						<div>
							<CardTitle>Top 5 文件</CardTitle>
							<CardDescription className="mt-1">最近 14 天完整下载最多</CardDescription>
						</div>
						<Link
							to="/traffic?days=14&table=files&sort=downloads&order=desc"
							className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-ink"
						>
							查看全部
							<ArrowRight className="size-3" aria-hidden="true" />
						</Link>
					</CardHeader>
					<CardContent className="flex-1 pt-0">
						{statsQuery.isLoading ? (
							<div className="grid gap-2">
								{Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="h-9 w-full" />)}
							</div>
						) : topFiles.length > 0 ? (
							<div className="-mx-2 overflow-x-auto scrollbar-thin">
								<Table className="min-w-[420px]">
									<TableHeader>
										<TableRow className="hover:bg-transparent">
											<TableHead>文件</TableHead>
											<TableHead>版本</TableHead>
											<TableHead className="text-right">下载</TableHead>
											<TableHead className="text-right">流量</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{topFiles.map((row) => (
											<TableRow key={`${row.tag}/${row.file}`}>
												<TableCell className="max-w-[220px] truncate font-mono text-[11px]" title={row.file}>
													{row.file}
												</TableCell>
												<TableCell className="text-xs text-muted">{row.tag}</TableCell>
												<TableCell className="text-right text-xs font-medium tabular">{formatNumber(row.downloads)}</TableCell>
												<TableCell className="text-right text-xs text-muted tabular">{formatBytes(row.declaredResponseBytes)}</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</div>
						) : (
							<EmptyState icon={Download} title="暂无下载记录" description="有下载流量后会显示热门文件。" className="py-8" />
						)}
					</CardContent>
				</Card>
			</section>

			<p className="mt-4 text-[11px] text-muted">
				统计按本地自然日聚合 · 完整下载按 GET 200 计数 · 流量为声明字节，非实际传输量。
			</p>
		</div>
	);
}
