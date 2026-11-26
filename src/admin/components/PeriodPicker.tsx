import { useEffect, useState } from 'preact/hooks';

export function PeriodPicker({ days, onChange }: { days: number; onChange: (days: number) => void }) {
	const [custom, setCustom] = useState(String(days));

	useEffect(() => setCustom(String(days)), [days]);

	function apply(value: string) {
		const number = Number(value);
		if (Number.isInteger(number) && number >= 1 && number <= 90) onChange(number);
		else setCustom(String(days));
	}

	return (
		<div class="period-picker">
			<div class="segments" role="group" aria-label="统计周期">
				{[7, 30, 90].map((value) => (
					<button
						type="button"
						key={value}
						aria-pressed={days === value}
						onClick={() => onChange(value)}
					>
						{value} 天
					</button>
				))}
			</div>
			<label class="period-custom">
				自定义
				<input
					type="number"
					min="1"
					max="90"
					inputMode="numeric"
					value={custom}
					onInput={(event) => setCustom((event.currentTarget as HTMLInputElement).value)}
					onBlur={(event) => apply((event.currentTarget as HTMLInputElement).value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter') apply((event.currentTarget as HTMLInputElement).value);
					}}
				/>
			</label>
		</div>
	);
}
