import { ChevronRight, RefreshCw } from 'lucide-static';
import { useEffect, useState } from 'preact/hooks';
import { ApiError, api, errorMessage } from '../api';
import { formatBytes, formatDateTime } from '../format';
import type { ReleasesRoute, Route } from '../router';
import { Icon } from '../components/Icon';
import { Notice } from '../components/Notice';
import type { CatalogResponse, Tone } from '../types';

export function ReleasesView({ token, timeZone, route, navigate, onUnauthorized }: {
	token: string;
	timeZone: string;
	route: ReleasesRoute;
	navigate: (next: Route, replace?: boolean) => void;
	onUnauthorized: () => void;
}) {
	const [data, setData] = useState<CatalogResponse | null>(null);
	const [loading, setLoading] = useState(false);
	const [notice, setNotice] = useState<{ text: string; tone: Tone }>({ text: '', tone: '' });
	const [refreshKey, setRefreshKey] = useState(0);

	useEffect(() => {
		const controller = new AbortController();
		setLoading(true);
		api<CatalogResponse>('/releases', token, { signal: controller.signal })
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

	const query = route.q?.trim().toLowerCase() ?? '';
	const releases = data?.releases ?? [];
	const visible = releases.map((release) => ({
		...release,
		files: release.tag.toLowerCase().includes(query)
			? release.files
			: release.files.filter((file) => file.name.toLowerCase().includes(query)),
	})).filter((release) => release.files.length || release.tag.toLowerCase().includes(query));
	const fileCount = visible.reduce((count, release) => count + release.files.length, 0);

	async function copy(label: string, value: string) {
		try {
			await navigator.clipboard.writeText(value);
			setNotice({ text: `已${label}。`, tone: '' });
		} catch {
			setNotice({ text: `无法访问剪贴板，可手动选取并复制。 ${value}`, tone: 'warn' });
		}
	}

	return (
		<>
			<header class="page-header">
				<div>
					<h1>版本目录</h1>
					<p class="muted">查看已校验的镜像文件、大小、SHA-256 与下载链接。时间按 {timeZone} 显示。</p>
				</div>
				<div class="actions">
					<button type="button" class="primary icon-label" disabled={loading} onClick={() => setRefreshKey((value) => value + 1)}>
						<Icon svg={RefreshCw} />{loading ? '读取中…' : '更新数据'}
					</button>
				</div>
			</header>
			<Notice text={notice.text} tone={notice.tone} />
			<section id="releases" aria-busy={loading}>
				<div class="panel data-panel">
					<div class="filters catalog-filter">
						<label>
							搜索版本或文件
							<input
								type="search"
								placeholder="版本号或文件名"
								value={route.q ?? ''}
								onInput={(event) => navigate({ ...route, q: (event.currentTarget as HTMLInputElement).value || undefined }, true)}
							/>
						</label>
						<p class="muted">{visible.length} 个版本 · {fileCount} 个文件</p>
					</div>
					<div>
						{visible.map((release, index) => (
							<details class="release" open={query ? true : index === 0} key={release.tag}>
								<summary>
									<Icon svg={ChevronRight} className="disclosure-icon" />
									<span class="release-heading">
										<strong>{release.tag}</strong>
										<span class={release.prerelease ? 'state warn' : 'state'}>{release.prerelease ? '预发布版' : '稳定版'}</span>
										<span class="muted">发布 {formatDateTime(release.publishedAt, timeZone)}</span>
										<span class="muted">镜像 {formatDateTime(release.mirroredAt, timeZone)}</span>
									</span>
								</summary>
								<div class="table-scroll" role="region" aria-label={`${release.tag} 文件表`} tabIndex={0}>
									<table>
										<thead>
											<tr><th scope="col">文件名</th><th scope="col">大小</th><th scope="col">SHA-256</th><th scope="col">操作</th></tr>
										</thead>
										<tbody>
											{release.files.map((file) => {
												const url = new URL(file.url, window.location.origin).href;
												return (
													<tr key={file.name}>
														<td>{file.name}</td>
														<td>{formatBytes(file.size)}</td>
														<td><code class="checksum" title={file.sha256}>{file.sha256}</code></td>
														<td>
															<div class="copy-actions">
																<button type="button" onClick={() => copy('复制校验值', file.sha256)}>复制校验值</button>
																<button type="button" onClick={() => copy('复制链接', url)}>复制链接</button>
															</div>
														</td>
													</tr>
												);
											})}
										</tbody>
									</table>
								</div>
							</details>
						))}
						{!visible.length && (
							<p class="empty">{data ? (query ? '没有匹配的版本或文件。' : '当前没有已校验的镜像版本。') : '等待读取版本目录。'}</p>
						)}
					</div>
				</div>
			</section>
		</>
	);
}
