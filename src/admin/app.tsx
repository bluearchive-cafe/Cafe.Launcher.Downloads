import { useEffect, useState } from 'preact/hooks';
import { ApiError, api } from './api';
import { Login } from './components/Login';
import { Sidebar } from './components/Sidebar';
import { defaultTrafficRoute, useRoute, type Route, type View } from './router';
import { ReleasesView } from './views/ReleasesView';
import { SyncView } from './views/SyncView';
import { TrafficView } from './views/TrafficView';

const tokenKey = 'cafe-mirror-admin-token';

function readToken(): string {
	try {
		return sessionStorage.getItem(tokenKey) ?? '';
	} catch {
		return '';
	}
}

function saveToken(value: string) {
	try {
		if (value) sessionStorage.setItem(tokenKey, value);
		else sessionStorage.removeItem(tokenKey);
	} catch {
		// Credentials remain usable for the current page when storage is disabled.
	}
}

export function App() {
	const [route, navigate] = useRoute();
	const [token, setToken] = useState(readToken);
	const [loginMessage, setLoginMessage] = useState('');
	const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

	useEffect(() => {
		document.title = route.view === 'traffic'
			? '下载统计 · Cafe Launcher 下载镜像'
			: route.view === 'releases'
				? '版本目录 · Cafe Launcher 下载镜像'
				: '同步记录 · Cafe Launcher 下载镜像';
	}, [route.view]);

	async function login(value: string): Promise<string | null> {
		try {
			await api('/status', value);
			saveToken(value);
			setToken(value);
			setLoginMessage('');
			return null;
		} catch (error) {
			return error instanceof ApiError && error.status === 401
				? '管理员令牌无效。'
				: '无法连接管理接口，请稍后重试。';
		}
	}

	function unauthorized() {
		saveToken('');
		setToken('');
		setLoginMessage('管理员令牌已失效，请重新连接。');
	}

	function logout() {
		saveToken('');
		setToken('');
		setLoginMessage('');
	}

	function go(view: View) {
		if (view === 'traffic') navigate(route.view === 'traffic' ? route : defaultTrafficRoute());
		else if (view === 'releases') navigate({ view, q: route.view === 'releases' ? route.q : undefined });
		else navigate({ view: 'sync' });
	}

	return (
		<div class="layout">
			<Sidebar view={route.view} connected={Boolean(token)} onNavigate={go} onLogout={logout} />
			<main id="main" tabIndex={-1}>
				{!token && <Login message={loginMessage} onLogin={login} />}
				{token && route.view === 'traffic' && (
					<TrafficView
						token={token}
						timeZone={timeZone}
						route={route}
						navigate={navigate}
						onUnauthorized={unauthorized}
					/>
				)}
				{token && route.view === 'releases' && (
					<ReleasesView
						token={token}
						timeZone={timeZone}
						route={route}
						navigate={navigate}
						onUnauthorized={unauthorized}
					/>
				)}
				{token && route.view === 'sync' && (
					<SyncView
						token={token}
						timeZone={timeZone}
						route={route}
						navigate={navigate}
						onUnauthorized={unauthorized}
					/>
				)}
			</main>
		</div>
	);
}
