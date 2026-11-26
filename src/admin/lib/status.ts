import type { SyncRun } from '../../contracts';

export type StatusVariant = 'success' | 'warning' | 'danger' | 'neutral';

export function syncRunState(run: SyncRun | undefined, active = false): { label: string; variant: StatusVariant } {
	if (active) return { label: '进行中', variant: 'warning' };
	if (run?.errors.length) return { label: '有错误', variant: 'danger' };
	if (run?.pending.length) return { label: '待续传', variant: 'warning' };
	if (run?.locked) return { label: '已跳过', variant: 'neutral' };
	if (run) return { label: '完成', variant: 'success' };
	return { label: '尚无记录', variant: 'neutral' };
}

export const triggerLabels = {
	manual: '手动触发',
	scheduled: '定时触发',
	unknown: '来源未知',
} as const;
