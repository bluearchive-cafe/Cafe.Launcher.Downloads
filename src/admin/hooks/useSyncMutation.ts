import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { SyncResult } from '../../contracts';
import { useToast } from '../components/toast';
import { api, errorMessage } from '../lib/api';
import { formatNumber } from '../lib/format';

export function useSyncMutation(token: string) {
	const queryClient = useQueryClient();
	const toast = useToast();
	return useMutation({
		mutationFn: () => api<SyncResult>('/sync', token, {
			method: 'POST',
			acceptStatuses: [409, 502],
		}),
		onSuccess: (result) => {
			if (result.locked) {
				toast.info('已有同步批次在运行', '请稍后刷新。');
			} else if (result.errors.length) {
				toast.error('同步完成但有错误', `${formatNumber(result.errors.length)} 项错误，详情见同步历史。`);
			} else {
				toast.success(
					'同步完成',
					`上传 ${formatNumber(result.uploaded)} 个文件，${formatNumber(result.pending.length)} 个版本待处理。`,
				);
			}
			void queryClient.invalidateQueries();
		},
		onError: (error) => toast.error('同步失败', errorMessage(error)),
	});
}
