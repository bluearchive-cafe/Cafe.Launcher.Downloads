import { ChevronRight, RefreshCw } from 'lucide-static';
import { useEffect, useState } from 'preact/hooks';
import type { SyncResult } from '../../contracts';
import { ApiError, api, errorMessage } from '../api';
import { formatBytes, formatDateTime, formatNumber } from '../format';
import type { Route, SyncRoute } from '../router';
import { Icon } from '../components/Icon';
import { Notice } from '../components/Notice';
import type { SyncHistory, SyncRun, Tone } from '../types';

const triggerLabels = { manual: '手动触发', scheduled: '定时触发', unknown: '来源未知' };

function runState(run: SyncRun): [string, string] {
	if (run.errors.length) return ['有错误', 'error'];
	if (run.pending.length) return ['待续传', 'warn'];
	return ['完成', ''];
}

export function SyncView({ token, timeZone, route, navigate, onUnauthorized }: {
	token: string;
	timeZone: string;
	route: SyncRoute;
	navigate: (next: Route, replace?: boolean) => void;
	onUnauthorized: () => void;
}) {
	const [data, setData] = useState<SyncHistory | null>(null);
	const [loading, setLoading] = useState(false);
	const [syncing, setSyncing] = useState(false);
	const [notice, setNotice] = useState<{ text: string; tone: Tone }>({ text: '', tone: '' });
	const [refreshKey, setRefreshKey] = useState(0);

	useEffect(() => {
		const controller = new AbortController();
		setLoading(true);
		api<SyncHistory>('/sync/history', token, { signal: controller.signal })
			.then((result) => {
				setData(result);
				setNotice({ text: '', tone: '' });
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
	}, [token, refreshKey]);

	useEffect(() => {
		if (!data?.active && !syncing) return;
		const timer = setInterval(() => {
			if (!document.hidden) setRefreshKey((value) => value + 1);
		}, 15_000);
		return () => clearInterval(timer);
	}, [data?.active, syncing]);

	async function startSync() {
		if (syncing || data?.active) return;
		setSyncing(true);
		setNotice({ text: '已提交同步请求，处理可能持续数分钟。', tone: '' });
		try {
			const result = await api<SyncResult>('/sync', token, { method: 'POST', acceptStatuses: [409, 502] });
			if (result.locked) setNotice({ text: '已有同步批次在运行。', tone: 'warn' });
			else if (result.errors.length) {
				setNotice({ text: `本轮同步报告 ${result.errors.length} 项错误。详情见同步历史。`, tone: 'error' });
			} else {
				setNotice({ text: `同步完成，上传 ${result.uploaded} 个文件，${result.pending.length} 个版本待处理。`, tone: '' });
			}
			setRefreshKey((value) => value + 1);
		} catch (error) {
			if (error instanceof ApiError && error.status === 401) onUnauthorized();
			else setNotice({ text: errorMessage(error), tone: 'error' });
		} finally {
			setSyncing(false);
		}
	}

	const runs = data?.runs ?? [];
	const latest = runs[0];
	const [latestLabel] = latest ? runState(latest) : ['—'];

	return (
		<>
			<header class="page-header">
				<div>
					<h1>同步记录</h1>
					<p class="muted">查看镜像同步批次、待处理版本和错误详情。时间按 {timeZone} 显示。</p>
				</div>
				<div class="actions">
					<button type="button" class="primary" disabled={syncing || Boolean(data?.active) || !data} onClick={startSync}>
						{syncing ? '同步中…' : '立即同步'}
					</button>
					<button type="button" class="icon-label" disabled={loading} onClick={() => setRefreshKey((value) => value + 1)}>
						<Icon svg={RefreshCw} />{loading ? '读取中…' : '更新'}
					</button>
				</div>
			</header>
			<Notice text={notice.text} tone={notice.tone} />
			<section id="sync" aria-busy={loading}>
				<div class="panel sync-overview">
					<div class="sync-heading">
						<div>
							<h2>最近一轮</h2>
							<p id="latest-time" class="muted">
								{latest ? `${formatDateTime(latest.finishedAt, timeZone)} · ${latestLabel}` : '尚无同步结果'}
							</p>
						</div>
						<span id="sync-state" class={syncing || data?.active ? 'state warn' : 'state'}>
							{syncing || data?.active ? '同步进行中' : data ? '空闲' : '等待数据'}
						</span>
					</div>
					<dl class="metrics">
						<div><dt>上传文件</dt><dd>{latest ? formatNumber(latest.uploaded) : '—'}</dd></div>
						<div><dt>上传体积</dt><dd>{latest ? formatBytes(latest.uploadedBytes) : '—'}</dd></div>
						<div><dt>就绪版本</dt><dd>{latest ? formatNumber(latest.ready.length) : '—'}</dd></div>
						<div><dt>待处理版本</dt><dd>{latest ? formatNumber(latest.pending.length) : '—'}</dd></div>
					</dl>
				</div>
				<div class="panel data-panel">
					<div class="section-header">
						<h2>同步历史</h2>
						<p id="history-note" class="muted">{data ? `显示 ${runs.length} 轮 · 最多保留 ${data.limit} 轮` : ''}</p>
					</div>
					<div id="history">
						{runs.length > 0 ? (
							<>
								<div class="history-columns" aria-hidden="true">
									{['结束时间', '触发方式', '状态', '上传文件', '详情'].map((label) => <span key={label}>{label}</span>)}
								</div>
								{runs.map((run) => {
									const [label, tone] = runState(run);
									return (
										<details class="history-run" key={`${run.startedAt}/${run.finishedAt}/${run.trigger}`}>
											<summary>
												<span>{formatDateTime(run.finishedAt, timeZone)}</span>
												<span>{triggerLabels[run.trigger]}</span>
												<span class={`state ${tone}`}>{label}</span>
												<span>{formatNumber(run.uploaded)} 个</span>
												<span class="icon-label history-disclosure">详情<Icon svg={ChevronRight} /></span>
											</summary>
											<div class="run-details">
												<p>开始时间　{formatDateTime(run.startedAt, timeZone)}</p>
												<p>上传体积　{formatBytes(run.uploadedBytes)} · 元数据来源　{run.metadataSource || '—'}</p>
												<p>就绪版本　{run.ready.join('、') || '—'}</p>
												<p>待处理版本　{run.pending.join('、') || '—'}</p>
												{run.errors.length > 0 && (
													<>
														<p>同步错误</p>
														<ul>{run.errors.map((error) => <li key={`${error.tag}/${error.message}`}>{error.tag || '同步批次'} · {error.message}</li>)}</ul>
													</>
												)}
											</div>
										</details>
									);
								})}
							</>
						) : (
							<p class="empty">{data ? '暂无同步记录。' : '等待读取同步记录。'}</p>
						)}
					</div>
				</div>
			</section>
		</>
	);
}
