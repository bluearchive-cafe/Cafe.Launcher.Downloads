import { useQuery } from '@tanstack/react-query';
import {
	ChevronRight, Clock3, History, Loader2, Play, RefreshCw,
} from 'lucide-react';
import { Fragment, useState } from 'react';
import type { SyncHistory } from '../../contracts';
import { PageHeader } from '../components/shell';
import {
	Alert, Badge, Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle,
	EmptyState, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '../components/ui';
import { useSyncMutation } from '../hooks/useSyncMutation';
import { api, errorMessage } from '../lib/api';
import {
	formatBytes, formatDateTime, formatNumber, formatRelative, formatShortDateTime, runDuration, timeZone,
} from '../lib/format';
import { syncRunState, triggerLabels } from '../lib/status';
import { cn } from '../lib/utils';

export function Sync({ token }: { token: string }) {
	const [expanded, setExpanded] = useState<Set<string>>(new Set());
	const syncMutation = useSyncMutation(token);

	const syncQuery = useQuery({
		queryKey: ['sync-history'],
		queryFn: () => api<SyncHistory>('/sync/history', token),
		refetchInterval: (query) => (query.state.data?.active || syncMutation.isPending ? 15_000 : false),
	});

	const data = syncQuery.data;
	const runs = data?.runs ?? [];
	const latest = runs[0];
	const syncing = syncMutation.isPending || Boolean(data?.active);
	const state = syncRunState(latest, syncing);

	function toggle(key: string) {
		setExpanded((previous) => {
			const next = new Set(previous);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});
	}

	return (
		<div className="animate-fade-in">
			<PageHeader
				title="同步"
				description={`同步批次、待处理版本与错误详情 · 时区 ${timeZone}`}
				actions={(
					<>
						<Button
							variant="secondary"
							size="sm"
							onClick={() => void syncQuery.refetch()}
							disabled={syncQuery.isFetching}
						>
							<RefreshCw className={cn('size-3.5', syncQuery.isFetching && 'animate-spin')} />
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

			{syncQuery.error && (
				<Alert
					tone="danger"
					title="无法读取同步记录"
					className="mb-4"
					action={(
						<Button variant="secondary" size="sm" onClick={() => void syncQuery.refetch()}>
							重试
						</Button>
					)}
				>
					{errorMessage(syncQuery.error)}
				</Alert>
			)}

			{syncing && (
				<Alert tone="info" className="mb-4">
					同步进行中，页面会每 2 秒自动刷新（生产环境为 15 秒）。
				</Alert>
			)}

			<Card className="mb-3">
				<CardHeader className="pb-3">
					<div>
						<CardTitle>最近一轮</CardTitle>
						<CardDescription className="mt-1">
							{latest
								? `${formatRelative(latest.finishedAt)} · ${triggerLabels[latest.trigger]}`
								: '尚无同步结果'}
						</CardDescription>
					</div>
					<Badge variant={state.variant} dot pulse={syncing}>{state.label}</Badge>
				</CardHeader>
				<CardContent className="pt-0">
					{syncQuery.isLoading ? (
						<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
							{Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-12 w-full" />)}
						</div>
					) : latest ? (
						<>
							{syncing && (
								<p className="mb-3 text-[11px] text-muted">新一轮同步进行中，以下为上一轮完成结果。</p>
							)}
							<dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-xs sm:grid-cols-3 xl:grid-cols-4">
								<div>
									<dt className="text-muted">开始时间</dt>
									<dd className="mt-1 font-medium tabular">{formatDateTime(latest.startedAt, timeZone)}</dd>
								</div>
								<div>
									<dt className="text-muted">结束时间</dt>
									<dd className="mt-1 font-medium tabular">{formatDateTime(latest.finishedAt, timeZone)}</dd>
								</div>
								<div>
									<dt className="text-muted">耗时</dt>
									<dd className="mt-1 font-medium tabular">{runDuration(latest.startedAt, latest.finishedAt)}</dd>
								</div>
								<div>
									<dt className="text-muted">触发方式</dt>
									<dd className="mt-1 font-medium">{triggerLabels[latest.trigger]}</dd>
								</div>
								<div>
									<dt className="text-muted">上传文件</dt>
									<dd className="mt-1 font-medium tabular">{formatNumber(latest.uploaded)} 个</dd>
								</div>
								<div>
									<dt className="text-muted">上传体积</dt>
									<dd className="mt-1 font-medium tabular">{formatBytes(latest.uploadedBytes)}</dd>
								</div>
								<div>
									<dt className="text-muted">元数据来源</dt>
									<dd className="mt-1 font-medium">{latest.metadataSource || '—'}</dd>
								</div>
								<div>
									<dt className="text-muted">批次状态</dt>
									<dd className="mt-1 font-medium">{latest.locked ? '锁竞争，已跳过' : '正常完成'}</dd>
								</div>
							</dl>

							<div className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
								<div>
									<p className="text-xs text-muted">就绪版本</p>
									<div className="mt-1.5 flex flex-wrap gap-1.5">
										{latest.ready.length > 0
											? latest.ready.map((tag) => <Badge key={tag} variant="outline">{tag}</Badge>)
											: <span className="text-xs text-muted">—</span>}
									</div>
								</div>
								<div>
									<p className="text-xs text-muted">待处理版本</p>
									<div className="mt-1.5 flex flex-wrap gap-1.5">
										{latest.pending.length > 0
											? latest.pending.map((tag) => <Badge key={tag} variant="warning" dot>{tag}</Badge>)
											: <span className="text-xs text-muted">—</span>}
									</div>
								</div>
							</div>

							{latest.errors.length > 0 && (
								<div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
									<p className="font-medium">同步错误</p>
									<ul className="mt-1 list-disc space-y-1 pl-4">
										{latest.errors.map((error) => (
											<li key={`${error.tag}/${error.message}`}>
												{error.tag || '同步批次'} · {error.message}
											</li>
										))}
									</ul>
								</div>
							)}

							{syncing && (
								<div className="mt-4 h-1 overflow-hidden rounded-full bg-neutral-100" aria-hidden="true">
									<div className="h-full w-1/2 animate-pulse rounded-full bg-ink" />
								</div>
							)}
						</>
					) : (
						<EmptyState
							icon={Clock3}
							title="尚无同步记录"
							description="手动触发一次同步，或等待下一次定时任务。"
							className="py-8"
						/>
					)}
				</CardContent>
				<CardFooter className="justify-between">
					<p className="text-[11px] text-muted">同步每 10 分钟自动运行一次；手动同步会等待当前有界批次完成。</p>
					<span className="text-[11px] text-muted">最多保留 {data?.limit ?? 20} 轮</span>
				</CardFooter>
			</Card>

			<Card className="overflow-hidden">
				<CardHeader className="border-b border-line pb-4">
					<div>
						<CardTitle>同步历史</CardTitle>
						<CardDescription className="mt-1">
							{data ? `显示 ${runs.length} 轮 · 区分定时与手动触发` : '等待读取同步记录'}
						</CardDescription>
					</div>
					<History className="size-4 text-subtle" aria-hidden="true" />
				</CardHeader>

				{syncQuery.isLoading ? (
					<div className="grid gap-2 p-4">
						<Skeleton className="h-9 w-full" />
						{Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="h-11 w-full" />)}
					</div>
				) : runs.length > 0 ? (
					<div className="overflow-x-auto scrollbar-thin">
						<Table className="min-w-[820px]">
							<caption className="sr-only">最近同步批次</caption>
							<TableHeader>
								<TableRow className="hover:bg-transparent">
									<TableHead>结束时间</TableHead>
									<TableHead>触发方式</TableHead>
									<TableHead>状态</TableHead>
									<TableHead className="text-right">上传</TableHead>
									<TableHead className="text-right">待处理</TableHead>
									<TableHead className="text-right">耗时</TableHead>
									<TableHead className="text-right">详情</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{runs.map((run) => {
									const key = `${run.startedAt}/${run.finishedAt}/${run.trigger}`;
									const open = expanded.has(key);
									const runState = syncRunState(run);
									return (
										<Fragment key={key}>
											<TableRow>
												<TableCell className="text-xs text-muted tabular">{formatShortDateTime(run.finishedAt, timeZone)}</TableCell>
												<TableCell className="text-xs">{triggerLabels[run.trigger]}</TableCell>
												<TableCell><Badge variant={runState.variant} dot>{runState.label}</Badge></TableCell>
												<TableCell className="text-right text-xs tabular">{formatNumber(run.uploaded)}</TableCell>
												<TableCell className="text-right text-xs tabular">{formatNumber(run.pending.length)}</TableCell>
												<TableCell className="text-right text-xs text-muted tabular">{runDuration(run.startedAt, run.finishedAt)}</TableCell>
												<TableCell className="text-right">
													<Button
														variant="ghost"
														size="sm"
														aria-expanded={open}
														aria-controls={`run-${key}`}
														onClick={() => toggle(key)}
													>
														详情
														<ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
													</Button>
												</TableCell>
											</TableRow>
											{open && (
												<TableRow className="bg-neutral-50/50 hover:bg-neutral-50/50">
													<TableCell colSpan={7} className="p-0">
														<div id={`run-${key}`} className="grid gap-3 border-t border-line px-4 py-3 text-xs sm:grid-cols-2">
															<div className="grid grid-cols-2 gap-x-4 gap-y-2">
																<div>
																	<p className="text-muted">开始时间</p>
																	<p className="mt-0.5 font-medium tabular">{formatDateTime(run.startedAt, timeZone)}</p>
																</div>
																<div>
																	<p className="text-muted">上传体积</p>
																	<p className="mt-0.5 font-medium tabular">{formatBytes(run.uploadedBytes)}</p>
																</div>
																<div>
																	<p className="text-muted">元数据来源</p>
																	<p className="mt-0.5 font-medium">{run.metadataSource || '—'}</p>
																</div>
																<div>
																	<p className="text-muted">锁状态</p>
																	<p className="mt-0.5 font-medium">{run.locked ? '锁竞争，已跳过' : '正常'}</p>
																</div>
															</div>
															<div>
																<p className="text-muted">就绪版本</p>
																<div className="mt-1 flex flex-wrap gap-1.5">
																	{run.ready.length > 0
																		? run.ready.map((tag) => <Badge key={tag} variant="outline">{tag}</Badge>)
																		: <span className="text-muted">—</span>}
																</div>
																<p className="mt-3 text-muted">待处理版本</p>
																<div className="mt-1 flex flex-wrap gap-1.5">
																	{run.pending.length > 0
																		? run.pending.map((tag) => <Badge key={tag} variant="warning" dot>{tag}</Badge>)
																		: <span className="text-muted">—</span>}
																</div>
															</div>
															{run.errors.length > 0 && (
																<div className="sm:col-span-2">
																	<p className="text-danger">同步错误</p>
																	<ul className="mt-1 list-disc space-y-1 pl-4 text-danger">
																		{run.errors.map((error) => (
																			<li key={`${error.tag}/${error.message}`}>
																				{error.tag || '同步批次'} · {error.message}
																			</li>
																		))}
																	</ul>
																</div>
															)}
														</div>
													</TableCell>
												</TableRow>
											)}
										</Fragment>
									);
								})}
							</TableBody>
						</Table>
					</div>
				) : (
					<EmptyState
						icon={History}
						title="暂无同步记录"
						description="同步完成后，最近 20 轮记录会显示在这里。"
					/>
				)}
			</Card>

			<p className="mt-4 text-[11px] text-muted">
				时间按 {timeZone} 显示。「有错误」表示批次报告了版本级错误；「待续传」表示批次有界，下一轮会继续。
			</p>
		</div>
	);
}
