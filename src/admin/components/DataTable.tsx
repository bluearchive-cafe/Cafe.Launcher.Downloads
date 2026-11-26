import { useEffect, useRef, useState } from 'preact/hooks';
import type { StatsOrder, StatsResponse, StatsSort } from '../../contracts';
import { formatBytes, formatNumber } from '../format';

interface Column {
	key: StatsSort;
	label: string;
	className: string;
}

const fileColumns: Column[] = [
	{ key: 'file', label: '文件名', className: 'traffic-file' },
	{ key: 'tag', label: '发布版本', className: 'traffic-version' },
	{ key: 'downloads', label: '完整下载', className: 'num traffic-count' },
	{ key: 'declaredResponseBytes', label: '完整下载流量', className: 'num traffic-bytes' },
];

const requestColumns: Column[] = [
	{ key: 'day', label: '日期', className: 'traffic-date' },
	{ key: 'file', label: '文件名', className: 'traffic-file' },
	{ key: 'status', label: 'HTTP', className: 'traffic-status' },
	{ key: 'requests', label: '请求量', className: 'num traffic-count' },
	{ key: 'declaredResponseBytes', label: '响应流量', className: 'num traffic-bytes' },
	{ key: 'handlerMs', label: '处理耗时合计', className: 'num traffic-duration' },
	{ key: 'route', label: '路由', className: 'traffic-route' },
	{ key: 'tag', label: '版本', className: 'traffic-version' },
	{ key: 'method', label: '方法', className: 'traffic-method' },
	{ key: 'source', label: '来源', className: 'traffic-source' },
];

export function DataTable({ data, page, loading, onSort, onPage }: {
	data: StatsResponse | null;
	page: number;
	loading: boolean;
	onSort: (sort: StatsSort, order: StatsOrder) => void;
	onPage: (page: number) => void;
}) {
	const scroll = useRef<HTMLDivElement>(null);
	const [overflow, setOverflow] = useState(false);
	const table = data?.table ?? 'files';
	const columns = table === 'files' ? fileColumns : requestColumns;
	const total = data?.rows.total ?? 0;
	const limit = data?.rows.limit ?? 20;
	const offset = data?.rows.offset ?? 0;
	const sort = data?.rows.sort;
	const order = data?.rows.order ?? 'desc';
	const pageCount = Math.max(1, Math.ceil(total / limit));
	const start = total ? offset + 1 : 0;
	const end = Math.min(offset + limit, total);

	useEffect(() => {
		const element = scroll.current;
		if (!element) return;
		const update = () => setOverflow(element.scrollWidth > element.clientWidth);
		update();
		const observer = new ResizeObserver(update);
		observer.observe(element);
		const tableElement = element.querySelector('table');
		if (tableElement) observer.observe(tableElement);
		return () => observer.disconnect();
	}, [table, data]);

	function clickSort(column: Column) {
		if (sort === column.key) onSort(column.key, order === 'asc' ? 'desc' : 'asc');
		else onSort(column.key, column.key === 'day' || column.key === 'tag' || column.key === 'file' ? 'asc' : 'desc');
	}

	return (
		<>
			{overflow && <p class="muted scroll-hint">横向滚动可查看其余列</p>}
			<div
				ref={scroll}
				id="traffic-scroll"
				class="table-scroll"
				role="region"
				aria-label="流量统计表"
				tabIndex={0}
				aria-busy={loading}
			>
				{total > 0 ? (
					<table id="traffic-table" data-table={table}>
						<caption class="sr-only">{table === 'files' ? '按文件统计' : '请求明细'}</caption>
						<thead>
							<tr>
								{columns.map((column) => (
									<th
										key={column.key}
										scope="col"
										class={column.className}
										aria-sort={sort === column.key ? (order === 'asc' ? 'ascending' : 'descending') : 'none'}
									>
										<button type="button" class="sort-button" onClick={() => clickSort(column)}>
											{column.label}
											<span aria-hidden="true">{sort === column.key ? (order === 'asc' ? ' ▲' : ' ▼') : ''}</span>
										</button>
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{data?.table === 'files' && data.rows.items.map((row) => (
								<tr key={`${row.tag}/${row.file}`}>
									<td class="traffic-file">{row.file || '—'}</td>
									<td class="traffic-version">{row.tag || '—'}</td>
									<td class="num traffic-count">{formatNumber(row.downloads)}</td>
									<td class="num traffic-bytes">{formatBytes(row.declaredResponseBytes)}</td>
								</tr>
							))}
							{data?.table === 'requests' && data.rows.items.map((row) => (
								<tr key={`${row.day}/${row.route}/${row.tag}/${row.file}/${row.method}/${row.source}/${row.status}`}>
									<td class="traffic-date">{row.day}</td>
									<td class="traffic-file">{row.file || '—'}</td>
									<td class="traffic-status">
										<span class="http-code" data-family={String(Math.floor(row.status / 100))}>{row.status}</span>
									</td>
									<td class="num traffic-count">{formatNumber(row.requests)}</td>
									<td class="num traffic-bytes">{formatBytes(row.declaredResponseBytes)}</td>
									<td class="num traffic-duration">{formatNumber(row.handlerMs)} ms</td>
									<td class="traffic-route">{row.route}</td>
									<td class="traffic-version">{row.tag || '—'}</td>
									<td class="traffic-method">{row.method}</td>
									<td class="traffic-source">{row.source}</td>
								</tr>
							))}
						</tbody>
					</table>
				) : (
					<p class="empty">{data ? '所选条件下没有记录。' : '等待统计数据。'}</p>
				)}
			</div>
			<div class="table-footer">
				<p class="muted">
					{total ? `第 ${formatNumber(start)}–${formatNumber(end)} 条 · 共 ${formatNumber(total)} 条` : ''}
				</p>
				<div class="pagination" hidden={pageCount <= 1}>
					<button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>上一页</button>
					<span id="page-number" aria-live="polite">{Math.min(page, pageCount)} / {pageCount}</span>
					<button type="button" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>下一页</button>
				</div>
			</div>
		</>
	);
}
