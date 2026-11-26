import { Download, Loader2, LockKeyhole } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Input } from '../components/ui';

export function Login({
	onLogin,
	message,
}: {
	onLogin: (token: string) => Promise<string | null>;
	message?: string;
}) {
	const [token, setToken] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		document.title = '管理面板 · Cafe Launcher 下载镜像';
	}, []);

	async function submit(event: FormEvent) {
		event.preventDefault();
		const value = token.trim();
		if (!value) {
			setError('请输入管理员令牌。');
			return;
		}
		setBusy(true);
		setError(null);
		const failure = await onLogin(value);
		if (failure) setError(failure);
		setBusy(false);
	}

	return (
		<div id="main" className="dot-grid flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
			<div className="w-full max-w-[420px]">
				<div className="mb-6 flex items-center justify-center gap-2.5">
					<span className="flex size-10 items-center justify-center rounded-xl bg-ink text-white">
						<Download className="size-5" aria-hidden="true" />
					</span>
					<div>
						<p className="text-base font-semibold leading-5 tracking-tight">Cafe Launcher</p>
						<p className="text-xs leading-4 text-muted">下载镜像管理</p>
					</div>
				</div>

				<div className="rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-8">
					<h1 className="text-2xl font-semibold tracking-tight">管理面板</h1>
					<p className="mt-1 text-xs leading-relaxed text-muted">
						输入管理员令牌以查看流量、版本与同步状态。
					</p>

					<form className="mt-6 grid gap-4" onSubmit={submit}>
						<label className="grid gap-1.5 text-xs font-medium" htmlFor="admin-token">
							管理员令牌
							<Input
								id="admin-token"
								type="password"
								required
								autoFocus
								autoComplete="off"
								spellCheck={false}
								placeholder="ADMIN_TOKEN"
								value={token}
								onInput={(event) => setToken(event.currentTarget.value)}
							/>
						</label>

						{(error ?? message) && <Alert tone="danger">{error ?? message}</Alert>}

						<Button type="submit" variant="primary" className="w-full" disabled={busy}>
							{busy ? (
								<>
									<Loader2 className="size-4 animate-spin" aria-hidden="true" />
									连接中…
								</>
							) : (
								<>
									<LockKeyhole className="size-4" aria-hidden="true" />
									连接
								</>
							)}
						</Button>
					</form>

					<p className="mt-5 border-t border-line pt-4 text-[11px] leading-relaxed text-muted">
						令牌仅保存在当前标签页的 sessionStorage 中；退出管理会清除令牌。
					</p>
				</div>

				<p className="mt-4 text-center text-[11px] text-subtle">Cafe Launcher Downloads</p>
			</div>
		</div>
	);
}
