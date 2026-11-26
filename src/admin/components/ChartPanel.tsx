import {
	BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip, type ChartOptions,
} from 'chart.js';
import { ChevronLeft, ChevronRight } from 'lucide-static';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { StatsResponse } from '../../contracts';
import {
	formatBytes, formatCompact, formatDayAndMonth, formatMetric, metricLabels, metricValue, type Metric,
} from '../format';
import { Icon } from './Icon';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

const metricOrder: Metric[] = ['requests', 'downloads', 'bytes', 'errors'];

export function ChartPanel({ data, metric, onMetric, timeZone }: {
	data: StatsResponse | null;
	metric: Metric;
	onMetric: (metric: Metric) => void;
	timeZone: string;
}) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const [selected, setSelected] = useState(0);
	const daily = data?.daily ?? [];
	const dataSince = data?.dataSince ?? null;
	const values = daily.map((row) => dataSince && row.day < dataSince ? null : metricValue(row, metric));
	const hasValues = values.some((value) => value !== null && value > 0);
	const lastIndex = Math.max(0, daily.length - 1);

	useEffect(() => {
		setSelected(Math.max(0, daily.length - 1));
	}, [daily.length]);

	useEffect(() => {
		if (!canvas.current || !hasValues) return;
		const options: ChartOptions<'bar'> = {
			responsive: true,
			maintainAspectRatio: false,
			animation: false,
			interaction: { mode: 'index', intersect: false },
			plugins: {
				legend: { display: false },
				tooltip: {
					callbacks: {
						title: (items) => daily[items[0]?.dataIndex ?? 0]?.day ?? '',
						label: (context) => formatMetric(metric, Number(context.parsed.y ?? 0)),
					},
				},
			},
			scales: {
				x: {
					grid: { display: false },
					ticks: { maxTicksLimit: 10, autoSkip: true },
				},
				y: {
					beginAtZero: true,
					ticks: {
						maxTicksLimit: 5,
						callback: (value) => metric === 'bytes' ? formatBytes(Number(value)) : formatCompact(Number(value)),
					},
				},
			},
		};
		const chart = new Chart(canvas.current, {
			type: 'bar',
			data: {
				labels: daily.map((row) => formatDayAndMonth(row.day)),
				datasets: [{
					data: values,
					backgroundColor: daily.map((_, index) => index === selected ? '#144b37' : '#6e9784'),
					borderRadius: 3,
					maxBarThickness: 44,
				}],
			},
			options,
		});
		return () => chart.destroy();
	}, [daily, metric, selected, dataSince, hasValues]);

	function select(index: number) {
		if (!daily.length) return;
		setSelected(Math.min(lastIndex, Math.max(0, index)));
	}

	const selectedRow = daily[selected];
	const selectedValue = selectedRow && (!dataSince || selectedRow.day >= dataSince)
		? metricValue(selectedRow, metric)
		: null;

	return (
		<div class="panel chart-panel">
			<div class="chart-header">
				<h2 id="chart-title">每日{metricLabels[metric]}</h2>
				<div class="segments chart-metrics" role="group" aria-label="图表指标">
					{metricOrder.map((value) => (
						<button
							type="button"
							key={value}
							aria-pressed={metric === value}
							onClick={() => onMetric(value)}
						>
							{metricLabels[value]}
						</button>
					))}
				</div>
				{hasValues && (
					<div class="chart-controls" role="group" aria-label="查看每日数据">
						<button type="button" aria-label="前一天" aria-disabled={selected <= 0} onClick={() => select(selected - 1)}>
							<Icon svg={ChevronLeft} />
						</button>
						<output id="chart-value" aria-live="polite">
							{selectedRow && <><time dateTime={selectedRow.day}>{selectedRow.day}</time>{' · '}
								<strong>{selectedValue === null ? '无数据' : formatMetric(metric, selectedValue)}</strong></>}
						</output>
						<button type="button" aria-label="后一天" aria-disabled={selected >= lastIndex} onClick={() => select(selected + 1)}>
							<Icon svg={ChevronRight} />
						</button>
					</div>
				)}
			</div>
			{hasValues ? (
				<div
					class="chart-canvas"
					tabIndex={0}
					role="group"
					aria-label={`每日${metricLabels[metric]}柱状图，时区 ${timeZone}，使用左右方向键切换日期`}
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
					<canvas ref={canvas} role="img" aria-label={`每日${metricLabels[metric]}趋势`} />
				</div>
			) : (
				<p class="empty">{daily.length ? '所选日期内没有数据。' : '等待统计数据。'}</p>
			)}
			{dataSince && daily[0]?.day < dataSince && (
				<p class="muted footnote">统计口径自 {dataSince} 起，之前日期显示为无数据。</p>
			)}
			<table class="sr-only">
				<caption>每日{metricLabels[metric]}（时区 {timeZone}）</caption>
				<thead>
					<tr><th scope="col">日期</th><th scope="col">{metricLabels[metric]}</th></tr>
				</thead>
				<tbody>
					{daily.map((row) => (
						<tr key={row.day}>
							<th scope="row">{row.day}</th>
							<td>{dataSince && row.day < dataSince ? '无数据' : formatMetric(metric, metricValue(row, metric))}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
