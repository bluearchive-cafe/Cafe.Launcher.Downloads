import {
	ArrowDown, ArrowUp, BarChart3, ChevronLeft, ChevronRight, ChevronsUpDown, Copy, type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
	Area, AreaChart, CartesianGrid, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import type { StatsResponse } from '../../contracts';
import {
	formatBytes, formatCompact, formatMetric, formatNumber, formatDayAndMonth, metricLabels, metricValue, type Metric,
} from '../lib/format';
import { cn } from '../lib/utils';
import { useToast } from './toast';
import {
	Button, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, Input,
	SegmentedControl,
} from './ui';

export function Sparkline({ values, className }: { values: number[]; className?: string }) {
	const max = Math.max(...values, 1);
	return (
		<div className={cn('flex h-8 items-end gap-1', className)} aria-hidden="true">
			{values.map((value, index) => (
				<span
					key={`${index}-${value}`}
					className={cn(
						'min-w-0 flex-1 rounded-sm transition-colors',
						index === values.length - 1 ? 'bg-ink' : 'bg-neutral-200',
					)}
					style={{ height: `${Math.max(10, (value / max) * 100)}%` }}
				/>
			))}
		</div>
	);
}

export function KpiCard({
	label,
	value,
	unit,
	delta,
	deltaLabel = '较昨日',
	deltaTone = 'neutral',
	sparkValues,
	icon: Icon,
}: {
	label: string;
	value: string;
	unit?: string;
	delta?: string;
	deltaLabel?: string;
	deltaTone?: 'positive' | 'negative' | 'neutral';
	sparkValues?: number[];
	icon?: LucideIcon;
}) {
	return (
		<Card className="p-4">
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<p className="text-xs text-muted">{label}</p>
					<p className="mt-2 truncate text-[28px] font-semibold leading-none tracking-tight tabular">
						{value}
						{unit && <span className="ml-1 text-sm font-normal text-muted">{unit}</span>}
					</p>
				</div>
				{Icon && (
					<span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-neutral-50">
						<Icon className="size-4 text-muted" aria-hidden="true" />
					</span>
				)}
			</div>
			<div className="mt-3 flex items-end justify-between gap-3">
				<p className="text-[11px] text-muted">
					{delta && (
						<span className={cn(
							'font-medium',
							deltaTone === 'positive' && 'text-success',
							deltaTone === 'negative' && 'text-danger',
							deltaTone === 'neutral' && 'text-muted',
						)}>
							{delta}
						</span>
					)}
					{delta && ' '}
					{deltaLabel}
				</p>
				{sparkValues && <Sparkline values={sparkValues} className="w-20" />}
			</div>
		</Card>
	);
}

export function SimpleStat({
	label,
	value,
	unit,
	hint,
	icon: Icon,
}: {
	label: string;
	value: string;
	unit?: string;
	hint?: string;
	icon?: LucideIcon;
}) {
	return (
		<Card className="p-4">
			<div className="flex items-center justify-between gap-2">
				<p className="text-xs text-muted">{label}</p>
				{Icon && <Icon className="size-3.5 text-subtle" aria-hidden="true" />}
			</div>
			<p className="mt-2 truncate text-[24px] font-semibold leading-none tracking-tight tabular">
				{value}
				{unit && <span className="ml-1 text-xs font-normal text-muted">{unit}</span>}
			</p>
			{hint && <p className="mt-2 text-[11px] text-muted">{hint}</p>}
		</Card>
	);
}

interface ChartDatum {
	day: string;
	label: string;
	value: number | null;
}

interface TooltipItem {
	value?: number | string;
	payload?: ChartDatum;
}

function ChartTooltip({ active, payload, metric }: { active?: boolean; payload?: TooltipItem[]; metric: Metric }) {
	if (!active || !payload?.length) return null;
	const datum = payload[0]?.payload;
	if (!datum) return null;
	return (
		<div className="rounded-lg border border-line bg-surface px-3 py-2 shadow-lg">
			<p className="text-[11px] text-muted">{datum.day}</p>
			<p className="mt-0.5 text-sm font-semibold tabular">
				{datum.value === null ? '无数据' : formatMetric(metric, datum.value)}
			</p>
		</div>
	);
}

export function TrendChart({
	title,
	subtitle,
	daily,
	dataSince,
	metric,
	onMetric,
	timeZone,
	footer,
	className,
}: {
	title: string;
	subtitle: string;
	daily: StatsResponse['daily'];
	dataSince: string | null;
	metric: Metric;
	onMetric: (metric: Metric) => void;
	timeZone: string;
	footer?: ReactNode;
	className?: string;
}) {
	const chartData: ChartDatum[] = daily.map((row) => ({
		day: row.day,
		label: formatDayAndMonth(row.day),
		value: dataSince && row.day < dataSince ? null : metricValue(row, metric),
	}));
	const lastIndex = Math.max(0, chartData.length - 1);
	const [selected, setSelected] = useState(lastIndex);
	const hasValues = chartData.some((row) => row.value !== null && row.value > 0);
	const total = chartData.reduce((sum, row) => sum + (row.value ?? 0), 0);
	const selectedRow = chartData[selected];
	const selectedValue = selectedRow?.value ?? null;

	useEffect(() => {
		setSelected(lastIndex);
	}, [lastIndex]);

	function select(index: number) {
		if (!chartData.length) return;
		setSelected(Math.min(lastIndex, Math.max(0, index)));
	}

	return (
		<Card className={cn('flex flex-col', className)}>
			<CardHeader className="border-b border-line pb-4">
				<div className="min-w-0">
					<CardTitle>{title}</CardTitle>
					<CardDescription className="mt-1">{subtitle}</CardDescription>
					<p className="mt-2 text-xs text-muted">
						合计 <span className="font-medium text-ink tabular">{formatMetric(metric, total)}</span>
					</p>
				</div>
				<SegmentedControl
					label="图表指标"
					value={metric}
					onChange={onMetric}
					options={[
						{ value: 'requests', label: '请求' },
						{ value: 'downloads', label: '下载' },
						{ value: 'bytes', label: '流量' },
						{ value: 'errors', label: '错误' },
					]}
				/>
			</CardHeader>
			<CardContent className="flex-1 pt-4">
				{hasValues ? (
					<div
						className="h-[240px] outline-none sm:h-[280px]"
						tabIndex={0}
						role="group"
						aria-label={`每日${metricLabels[metric]}面积图，时区 ${timeZone}，使用左右方向键切换日期`}
						onKeyDown={(event) => {
							const next = {
								ArrowLeft: selected - 1,
								ArrowRight: selected + 1,
								Home: 0,
								End: lastIndex,
							}[event.key];
							if (next === undefined) return;
							event.preventDefault();
							select(next);
						}}
					>
						<ResponsiveContainer width="100%" height="100%">
							<AreaChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
								<defs>
									<linearGradient id="monoFill" x1="0" y1="0" x2="0" y2="1">
										<stop offset="0%" stopColor="#0A0A0A" stopOpacity={0.12} />
										<stop offset="100%" stopColor="#0A0A0A" stopOpacity={0.01} />
									</linearGradient>
								</defs>
								<CartesianGrid stroke="#E5E5E5" strokeDasharray="3 3" vertical={false} />
								<XAxis
									dataKey="label"
									tickLine={false}
									axisLine={false}
									minTickGap={24}
									tick={{ fill: '#737373', fontSize: 11 }}
								/>
								<YAxis
									width={56}
									tickLine={false}
									axisLine={false}
									tick={{ fill: '#737373', fontSize: 11 }}
									tickFormatter={(value) => (metric === 'bytes' ? formatBytes(Number(value)) : formatCompact(Number(value)))}
								/>
								<Tooltip
									cursor={{ stroke: '#D4D4D4', strokeDasharray: '3 3' }}
									content={<ChartTooltip metric={metric} />}
								/>
								<Area
									type="monotone"
									dataKey="value"
									stroke="#0A0A0A"
									strokeWidth={2}
									fill="url(#monoFill)"
									dot={false}
									activeDot={{ r: 4, fill: '#0A0A0A', stroke: '#fff', strokeWidth: 2 }}
									isAnimationActive={false}
									connectNulls={false}
								/>
								{selectedRow?.value !== null && selectedRow?.value !== undefined && (
									<ReferenceDot
										x={selectedRow.label}
										y={selectedRow.value}
										r={4}
										fill="#0A0A0A"
										stroke="#FFFFFF"
										strokeWidth={2}
										ifOverflow="extendDomain"
									/>
								)}
							</AreaChart>
						</ResponsiveContainer>
					</div>
				) : (
					<EmptyState
						icon={BarChart3}
						title="所选周期内没有数据"
						description={dataSince ? `统计口径自 ${dataSince} 起，之前日期显示为无数据。` : '等待统计数据。'}
					/>
				)}
				<div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
					<div className="flex items-center gap-1.5">
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label="前一天"
							disabled={selected <= 0}
							onClick={() => select(selected - 1)}
						>
							<ChevronLeft className="size-3.5" />
						</Button>
						<output className="min-w-[15ch] text-center text-xs text-muted tabular" aria-live="polite">
							{selectedRow ? (
								<>
									{selectedRow.day} · <span className="font-medium text-ink">{selectedValue === null ? '无数据' : formatMetric(metric, selectedValue)}</span>
								</>
							) : '—'}
						</output>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label="后一天"
							disabled={selected >= lastIndex}
							onClick={() => select(selected + 1)}
						>
							<ChevronRight className="size-3.5" />
						</Button>
					</div>
					{footer}
				</div>
			</CardContent>
			<table className="sr-only">
				<caption>每日{metricLabels[metric]}（时区 {timeZone}）</caption>
				<thead>
					<tr><th scope="col">日期</th><th scope="col">{metricLabels[metric]}</th></tr>
				</thead>
				<tbody>
					{chartData.map((row) => (
						<tr key={row.day}>
							<th scope="row">{row.day}</th>
							<td>{row.value === null ? '无数据' : formatMetric(metric, row.value)}</td>
						</tr>
					))}
				</tbody>
			</table>
		</Card>
	);
}

export function Pagination({
	total,
	limit,
	offset,
	onPage,
}: {
	total: number;
	limit: number;
	offset: number;
	onPage: (page: number) => void;
}) {
	const pageCount = Math.max(1, Math.ceil(total / limit));
	const page = Math.floor(offset / limit) + 1;
	const start = total ? offset + 1 : 0;
	const end = Math.min(offset + limit, total);

	return (
		<div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
			<p className="text-xs text-muted tabular">
				{total ? `第 ${formatNumber(start)}–${formatNumber(end)} 条 · 共 ${formatNumber(total)} 条` : '暂无记录'}
			</p>
			<div className="flex items-center gap-1.5">
				<Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
					<ChevronLeft className="size-3.5" />
					上一页
				</Button>
				<span className="min-w-[4rem] text-center text-xs text-muted tabular" aria-live="polite">
					{page} / {pageCount}
				</span>
				<Button variant="secondary" size="sm" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
					下一页
					<ChevronRight className="size-3.5" />
				</Button>
			</div>
		</div>
	);
}

export function PeriodPicker({ days, onChange }: { days: number; onChange: (days: number) => void }) {
	const [custom, setCustom] = useState(String(days));

	useEffect(() => setCustom(String(days)), [days]);

	function apply(value: string) {
		const number = Number(value);
		if (Number.isInteger(number) && number >= 1 && number <= 90) onChange(number);
		else setCustom(String(days));
	}

	return (
		<div className="flex items-center gap-2">
			<SegmentedControl
				label="统计周期"
				value={[7, 30, 90].includes(days) ? String(days) : 'custom'}
				onChange={(value) => {
					if (value === 'custom') return;
					onChange(Number(value));
				}}
				options={[
					{ value: '7', label: '7 天' },
					{ value: '30', label: '30 天' },
					{ value: '90', label: '90 天' },
				]}
			/>
			<label className="flex items-center gap-1.5 text-[11px] text-muted">
				<span className="sr-only">自定义天数</span>
				<Input
					type="number"
					min={1}
					max={90}
					inputMode="numeric"
					value={custom}
					aria-label="自定义统计天数"
					className="h-8 w-[4.4rem] px-2 text-xs tabular"
					onInput={(event) => setCustom(event.currentTarget.value)}
					onBlur={(event) => apply(event.currentTarget.value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter') apply(event.currentTarget.value);
					}}
				/>
				天
			</label>
		</div>
	);
}

export function SortHeader({
	label,
	field,
	sort,
	order,
	onSort,
}: {
	label: string;
	field: string;
	sort?: string;
	order: 'asc' | 'desc';
	onSort: (field: string) => void;
}) {
	const active = sort === field;
	return (
		<button
			type="button"
			onClick={() => onSort(field)}
			className={cn(
				'inline-flex min-h-6 items-center gap-1 text-xs font-medium transition-colors',
				active ? 'text-ink' : 'text-muted hover:text-ink',
			)}
		>
			{label}
			{active
				? order === 'asc'
					? <ArrowUp className="size-3" aria-hidden="true" />
					: <ArrowDown className="size-3" aria-hidden="true" />
				: <ChevronsUpDown className="size-3 opacity-40" aria-hidden="true" />}
		</button>
	);
}

function clipboardTimeout(milliseconds: number): Promise<never> {
	return new Promise((_, reject) => {
		window.setTimeout(() => reject(new Error('clipboard timeout')), milliseconds);
	});
}

function fallbackCopy(value: string): boolean {
	try {
		const textarea = document.createElement('textarea');
		textarea.value = value;
		textarea.setAttribute('readonly', '');
		textarea.style.position = 'fixed';
		textarea.style.top = '-1000px';
		textarea.style.opacity = '0';
		document.body.appendChild(textarea);
		textarea.select();
		const copied = document.execCommand('copy');
		document.body.removeChild(textarea);
		return copied;
	} catch {
		return false;
	}
}

export function CopyButton({
	value,
	label,
	toastLabel = '已复制',
	variant = 'ghost',
	size = 'icon-sm',
	showLabel = false,
	icon: Icon = Copy,
}: {
	value: string;
	label: string;
	toastLabel?: string;
	variant?: 'ghost' | 'secondary' | 'outline';
	size?: 'icon-sm' | 'sm';
	showLabel?: boolean;
	icon?: LucideIcon;
}) {
	const toast = useToast();

	async function copy() {
		try {
			await Promise.race([navigator.clipboard.writeText(value), clipboardTimeout(400)]);
			toast.success(toastLabel);
		} catch {
			if (fallbackCopy(value)) {
				toast.success(toastLabel);
				return;
			}
			toast.error('无法访问剪贴板', value);
		}
	}

	return (
		<Button
			type="button"
			variant={variant}
			size={showLabel ? 'sm' : size}
			onClick={copy}
			aria-label={label}
			title={label}
		>
			<Icon className="size-3.5" aria-hidden="true" />
			{showLabel && label}
		</Button>
	);
}
