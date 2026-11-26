import { useState } from 'preact/hooks';
import { Notice } from './Notice';

export function Login({ message, onLogin }: {
	message?: string;
	onLogin: (token: string) => Promise<string | null>;
}) {
	const [token, setToken] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	async function submit(event: Event) {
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
		<div class="login">
			<form class="panel login-panel" onSubmit={submit}>
				<h1>管理面板</h1>
				<p class="muted">输入管理员令牌以查看下载统计和管理版本同步。</p>
				<label for="token">管理员令牌</label>
				<input
					id="token"
					type="password"
					required
					autocomplete="off"
					spellcheck={false}
					placeholder="ADMIN_TOKEN"
					value={token}
					onInput={(event) => setToken((event.currentTarget as HTMLInputElement).value)}
				/>
				<Notice text={error ?? message} tone="error" />
				<button class="primary" type="submit" disabled={busy}>{busy ? '连接中…' : '连接'}</button>
			</form>
		</div>
	);
}
