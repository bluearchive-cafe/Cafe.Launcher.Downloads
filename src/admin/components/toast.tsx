import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react';
import {
	createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { cn } from '../lib/utils';

type Tone = 'success' | 'error' | 'info';

interface ToastItem {
	id: number;
	title: string;
	description?: string;
	tone: Tone;
}

interface ToastApi {
	success: (title: string, description?: string) => void;
	error: (title: string, description?: string) => void;
	info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastApi>({
	success: () => undefined,
	error: () => undefined,
	info: () => undefined,
});

const toneStyles: Record<Tone, string> = {
	success: 'border-green-200 bg-green-50 text-green-900',
	error: 'border-red-200 bg-red-50 text-red-900',
	info: 'border-line bg-surface text-ink',
};

const toneIcons = {
	success: CheckCircle2,
	error: CircleAlert,
	info: Info,
};

export function ToastProvider({ children }: { children: ReactNode }) {
	const [items, setItems] = useState<ToastItem[]>([]);
	const counter = useRef(0);

	const push = useCallback((tone: Tone, title: string, description?: string) => {
		const id = ++counter.current;
		setItems((previous) => [...previous.slice(-3), { id, title, description, tone }]);
		window.setTimeout(() => {
			setItems((previous) => previous.filter((item) => item.id !== id));
		}, 4200);
	}, []);

	const api = useMemo<ToastApi>(() => ({
		success: (title, description) => push('success', title, description),
		error: (title, description) => push('error', title, description),
		info: (title, description) => push('info', title, description),
	}), [push]);

	return (
		<ToastContext.Provider value={api}>
			{children}
			<div
				className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5"
				aria-live="polite"
				aria-atomic="false"
			>
				{items.map((item) => {
					const Icon = toneIcons[item.tone];
					return (
						<div
							key={item.id}
							role={item.tone === 'error' ? 'alert' : 'status'}
							className={cn(
								'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border p-3.5 shadow-lg animate-toast-in',
								toneStyles[item.tone],
							)}
						>
							<Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
							<div className="min-w-0 flex-1">
								<p className="text-sm font-medium">{item.title}</p>
								{item.description && <p className="mt-0.5 break-words text-xs opacity-70">{item.description}</p>}
							</div>
							<button
								type="button"
								className="rounded-md p-1 opacity-50 transition-opacity hover:opacity-100"
								aria-label="关闭提示"
								onClick={() => setItems((previous) => previous.filter((entry) => entry.id !== item.id))}
							>
								<X className="size-3.5" />
							</button>
						</div>
					);
				})}
			</div>
		</ToastContext.Provider>
	);
}

export function useToast() {
	return useContext(ToastContext);
}
