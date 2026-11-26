import { useQuery } from '@tanstack/react-query';
import {
	ChevronRight, Download, Hash, Link2, Package, RefreshCw, Search, X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { CatalogResponse } from '../../contracts';
import { CopyButton } from '../components/data';
import { PageHeader } from '../components/shell';
import {
	Alert, Badge, Button, Card, EmptyState, Input, Skeleton, Table, TableBody, TableCell,
	TableHead, TableHeader, TableRow,
} from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { formatBytes, formatDateTime, timeZone, truncateMiddle } from '../lib/format';
import { parseReleasesSearch, releasesSearch } from '../lib/routeState';
import { cn } from '../lib/utils';

function fileUrl(path: string): string {
	return new URL(path, window.location.origin).href;
}

function latestFile(files: { name: string; url: string }[]): { name: string; url: string } | undefined {
	return files.find((file) => file.name.includes('setup.exe')) ?? files[0];
}

function totalSize(files: { size: number }[]): number {
	return files.reduce((sum, file) => sum + file.size, 0);
}

export function Releases({ token }: { token: string }) {
	const [searchParams, setSearchParams] = useSearchParams();
	const search = parseReleasesSearch(searchParams);
	const [query, setQuery] = useState(search.q ?? '');
	const [expanded, setExpanded] = useState<Set<string>>(new Set());
	const releasesQuery = useQuery({
		queryKey: ['releases'],
		queryFn: () => api<CatalogResponse>('/releases', token),
	});
	const releases = releasesQuery.data?.releases ?? [];
	const normalized = query.trim().toLowerCase();

	useEffect(() => setQuery(search.q ?? ''), [search.q]);

	useEffect(() => {
		if (!releases.length) return;
		setExpanded((previous) => {
			if (previous.size) return previous;
			return new Set([releases[0].tag]);
		});
	}, [releases.length]);

	const visible = releases
		.map((release) => {
			const tagMatch = release.tag.toLowerCase().includes(normalized);
			const files = tagMatch
				? release.files
				: release.files.filter((file) => file.name.toLowerCase().includes(normalized));
			return { ...release, files, allFiles: release.files, tagMatch };
		})
		.filter((release) => release.tagMatch || release.files.length > 0);

	useEffect(() => {
		if (!normalized) return;
		setExpanded(new Set(visible.map((release) => release.tag)));
	}, [normalized, releasesQuery.data]);

	function updateQuery(value: string) {
		setQuery(value);
		setSearchParams(releasesSearch({ q: value.trim() || undefined }), { replace: true });
	}

	function toggle(tag: string) {
		setExpanded((previous) => {
			const next = new Set(previous);
			if (next.has(tag)) next.delete(tag);
			else next.add(tag);
			return next;
		});
	}

	const fileCount = visible.reduce((sum, release) => sum + release.files.length, 0);
	const latestMirrored = releases[0]?.mirroredAt;

	return (
		<div className="animate-fade-in">
			<PageHeader
				title="版本"
				description={`已校验的镜像文件、大小与校验值 · 时区 ${timeZone}`}
				actions={(
					<>
						<div className="relative">
							<Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle" aria-hidden="true" />
							<Input
								type="search"
								placeholder="搜索版本或文件"
								value={query}
								className="h-9 w-[230px] pl-8 pr-8 text-xs"
								onInput={(event) => updateQuery(event.currentTarget.value)}
							/>
							{query && (
								<button
									type="button"
									className="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-subtle hover:bg-neutral-100 hover:text-ink"
									aria-label="清除搜索"
									onClick={() => updateQuery('')}
								>
									<X className="size-3.5" />
								</button>
							)}
						</div>
						<Button
							variant="secondary"
							size="sm"
							onClick={() => void releasesQuery.refetch()}
							disabled={releasesQuery.isFetching}
						>
							<RefreshCw className={cn('size-3.5', releasesQuery.isFetching && 'animate-spin')} />
							刷新
						</Button>
					</>
				)}
			/>

			{releasesQuery.error && (
				<Alert
					tone="danger"
					title="无法读取版本目录"
					className="mb-4"
					action={(
						<Button variant="secondary" size="sm" onClick={() => void releasesQuery.refetch()}>
							重试
						</Button>
					)}
				>
					{errorMessage(releasesQuery.error)}
				</Alert>
			)}

			<div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
				<span>{visible.length} 个版本</span>
				<span aria-hidden="true">·</span>
				<span>{fileCount} 个文件</span>
				{latestMirrored && (
					<>
						<span aria-hidden="true">·</span>
						<span>最近镜像 {formatDateTime(latestMirrored, timeZone, { year: false })}</span>
					</>
				)}
				<Badge variant="outline" className="ml-auto">SHA-256 已校验</Badge>
			</div>

			<Card className="overflow-hidden">
				{releasesQuery.isLoading ? (
					<div className="grid gap-2 p-4">
						<Skeleton className="h-10 w-full" />
						{Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="h-12 w-full" />)}
					</div>
				) : visible.length > 0 ? (
					<div className="overflow-x-auto scrollbar-thin">
						<Table className="min-w-[900px]">
							<caption className="sr-only">已校验的镜像版本与文件</caption>
							<TableHeader>
								<TableRow className="hover:bg-transparent">
									<TableHead className="w-[26%]">版本</TableHead>
									<TableHead>渠道</TableHead>
									<TableHead>发布时间</TableHead>
									<TableHead>镜像时间</TableHead>
									<TableHead className="text-right">文件</TableHead>
									<TableHead className="text-right">体积</TableHead>
									<TableHead className="text-right">操作</TableHead>
								</TableRow>
							</TableHeader>
							{visible.map((release) => {
								const open = expanded.has(release.tag);
								const copyFile = latestFile(release.allFiles);
								const copyUrl = copyFile ? fileUrl(copyFile.url) : '';
								return (
									<TableBody key={release.tag}>
										<TableRow>
											<TableCell>
												<Button
													variant="ghost"
													size="sm"
													className="-ml-2 h-8 px-2"
													aria-expanded={open}
													aria-controls={`files-${release.tag}`}
													onClick={() => toggle(release.tag)}
												>
													<ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
													<span className="font-mono text-xs font-semibold">{release.tag}</span>
												</Button>
											</TableCell>
											<TableCell>
												<Badge variant={release.prerelease ? 'warning' : 'success'} dot>
													{release.prerelease ? '预发布版' : '稳定版'}
												</Badge>
											</TableCell>
											<TableCell className="text-xs text-muted tabular">{formatDateTime(release.publishedAt, timeZone, { year: false })}</TableCell>
											<TableCell className="text-xs text-muted tabular">{formatDateTime(release.mirroredAt, timeZone, { year: false })}</TableCell>
											<TableCell className="text-right text-xs text-muted tabular">{release.files.length}</TableCell>
											<TableCell className="text-right text-xs text-muted tabular">{formatBytes(totalSize(release.files))}</TableCell>
											<TableCell>
												<div className="flex justify-end gap-1">
													{copyUrl && (
														<CopyButton value={copyUrl} label="复制最新下载链接" toastLabel="已复制最新下载链接" icon={Link2} />
													)}
													{copyUrl && (
														<Button variant="ghost" size="icon-sm" asChild>
															<a href={copyUrl} target="_blank" rel="noopener" aria-label="打开最新下载链接">
																<Download className="size-3.5" aria-hidden="true" />
															</a>
														</Button>
													)}
												</div>
											</TableCell>
										</TableRow>
										{open && (
											<TableRow className="bg-neutral-50/50 hover:bg-neutral-50/50">
												<TableCell colSpan={7} className="p-0">
													<div id={`files-${release.tag}`} className="border-t border-line px-4 py-3">
														<div className="overflow-x-auto scrollbar-thin">
															<Table className="min-w-[760px]">
																<caption className="sr-only">{release.tag} 文件表</caption>
																<TableHeader>
																	<TableRow className="hover:bg-transparent">
																		<TableHead className="w-[46%]">文件名</TableHead>
																		<TableHead className="text-right">大小</TableHead>
																		<TableHead>SHA-256</TableHead>
																		<TableHead className="text-right">操作</TableHead>
																	</TableRow>
																</TableHeader>
																<TableBody>
																	{release.files.map((file) => {
																		const url = fileUrl(file.url);
																		return (
																			<TableRow key={file.name} className="bg-transparent">
																				<TableCell className="max-w-[440px] truncate font-mono text-[11px]" title={file.name}>{file.name}</TableCell>
																				<TableCell className="text-right text-xs text-muted tabular">{formatBytes(file.size)}</TableCell>
																				<TableCell>
																					<code className="font-mono text-[11px] text-muted" title={file.sha256}>
																						{truncateMiddle(file.sha256, 12, 10)}
																					</code>
																				</TableCell>
																				<TableCell>
																					<div className="flex justify-end gap-1">
																						<CopyButton value={file.sha256} label="复制校验值" toastLabel="已复制 SHA-256" icon={Hash} />
																						<CopyButton value={url} label="复制下载链接" toastLabel="已复制下载链接" icon={Link2} />
																						<Button variant="ghost" size="icon-sm" asChild>
																							<a href={url} target="_blank" rel="noopener" aria-label={`打开 ${file.name}`}>
																								<Download className="size-3.5" aria-hidden="true" />
																							</a>
																						</Button>
																					</div>
																				</TableCell>
																			</TableRow>
																		);
																	})}
																</TableBody>
															</Table>
														</div>
														<p className="mt-2 text-[10px] text-subtle">校验值用于确认下载文件完整性。下载链接遵循服务的下载鉴权配置。</p>
													</div>
												</TableCell>
											</TableRow>
										)}
									</TableBody>
								);
							})}
						</Table>
					</div>
				) : (
					<EmptyState
						icon={query ? Search : Package}
						title={query ? '没有匹配的版本或文件' : '暂无已校验的版本'}
						description={query ? '换一个版本号或文件名关键词。' : '同步完成后，已校验的文件会显示在这里。'}
						action={query ? (
							<Button variant="secondary" size="sm" onClick={() => updateQuery('')}>
								清除搜索
							</Button>
						) : undefined}
					/>
				)}
			</Card>

			<p className="mt-4 text-[11px] text-muted">
				只有通过 SHA256SUMS 校验的版本会出现在目录中；已发布的 tag 保持不可变。
			</p>
		</div>
	);
}
