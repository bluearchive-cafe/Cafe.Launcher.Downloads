import type { Tone } from '../types';

export function Notice({ text, tone = '' }: { text?: string | null; tone?: Tone }) {
	if (!text) return null;
	return <p class={`notice ${tone}`} role={tone === 'error' ? 'alert' : 'status'}>{text}</p>;
}
