export interface LocalDayRange {
	day: string;
	/** UTC epoch seconds, inclusive. */
	start: number;
	/** UTC epoch seconds, exclusive. */
	end: number;
}

interface LocalParts {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
	second: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
	let formatter = formatters.get(timeZone);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat('en-US', {
			timeZone,
			hourCycle: 'h23',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
		});
		formatters.set(timeZone, formatter);
	}
	return formatter;
}

function localParts(instant: number, timeZone: string): LocalParts {
	const parts = formatterFor(timeZone).formatToParts(new Date(instant));
	const values = new Map<string, string>(parts.map((part) => [part.type, part.value]));
	const value = (type: string) => Number(values.get(type));
	return {
		year: value('year'),
		month: value('month'),
		day: value('day'),
		hour: value('hour'),
		minute: value('minute'),
		second: value('second'),
	};
}

function offsetMs(instant: number, timeZone: string): number {
	// Intl formats whole seconds; drop milliseconds so the offset is stable.
	const wholeSecond = Math.floor(instant / 1000) * 1000;
	const parts = localParts(wholeSecond, timeZone);
	return Date.UTC(
		parts.year,
		parts.month - 1,
		parts.day,
		parts.hour,
		parts.minute,
		parts.second,
	) - wholeSecond;
}

/**
 * The UTC instant of local midnight for a calendar date in the given time zone.
 * Iterates because the offset itself depends on the instant (DST).
 */
export function localMidnightUtc(year: number, month: number, day: number, timeZone: string): number {
	const target = Date.UTC(year, month - 1, day);
	let guess = target;
	for (let attempt = 0; attempt < 4; attempt++) {
		const next = target - offsetMs(guess, timeZone);
		if (next === guess) break;
		guess = next;
	}
	return guess;
}

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

export function formatLocalDate(year: number, month: number, day: number): string {
	return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
}

/** Local calendar date of an instant, as YYYY-MM-DD. */
export function localDateOf(instant: number, timeZone: string): string {
	const parts = localParts(instant, timeZone);
	return formatLocalDate(parts.year, parts.month, parts.day);
}

/**
 * The last `days` local calendar days in `timeZone`, including today,
 * each with its exact UTC epoch-second boundaries.
 */
export function localDayRanges(now: number, days: number, timeZone: string): LocalDayRange[] {
	const today = localParts(now, timeZone);
	const base = Date.UTC(today.year, today.month - 1, today.day);
	const ranges: LocalDayRange[] = [];
	for (let remaining = days - 1; remaining >= 0; remaining--) {
		const date = new Date(base - remaining * 86_400_000);
		const year = date.getUTCFullYear();
		const month = date.getUTCMonth() + 1;
		const day = date.getUTCDate();
		const next = new Date(Date.UTC(year, month - 1, day + 1));
		const start = localMidnightUtc(year, month, day, timeZone);
		const end = localMidnightUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), timeZone);
		ranges.push({
			day: formatLocalDate(year, month, day),
			start: Math.floor(start / 1000),
			end: Math.floor(end / 1000),
		});
	}
	return ranges;
}

export function isValidTimeZone(timeZone: string): boolean {
	if (!timeZone || timeZone.length > 64 || !/^[A-Za-z0-9_+\/-]+$/.test(timeZone)) return false;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone });
		return true;
	} catch {
		return false;
	}
}
