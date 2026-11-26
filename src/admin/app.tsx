import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/shell';
import { ToastProvider } from './components/toast';
import { Skeleton } from './components/ui';
import { ApiError, api, errorMessage } from './lib/api';
import { Login } from './pages/Login';

const Overview = lazy(() => import('./pages/Overview').then((module) => ({ default: module.Overview })));
const Traffic = lazy(() => import('./pages/Traffic').then((module) => ({ default: module.Traffic })));
const Releases = lazy(() => import('./pages/Releases').then((module) => ({ default: module.Releases })));
const Sync = lazy(() => import('./pages/Sync').then((module) => ({ default: module.Sync })));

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

function PageFallback() {
	return (
		<div className="animate-fade-in" aria-busy="true">
			<div className="mb-5 flex items-end justify-between gap-4">
				<div className="grid gap-2">
					<Skeleton className="h-7 w-32" />
					<Skeleton className="h-3 w-64 max-w-full" />
				</div>
				<Skeleton className="h-9 w-28" />
			</div>
			<Skeleton className="h-[118px] w-full" />
			<div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
				{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-[104px]" />)}
			</div>
			<Skeleton className="mt-3 h-[360px] w-full" />
		</div>
	);
}

export function App() {
	const [queryClient] = useState(() => new QueryClient({
		defaultOptions: {
			queries: {
				retry: 1,
				staleTime: 30_000,
				refetchOnWindowFocus: true,
			},
		},
	}));
	const [token, setToken] = useState(readToken);
	const [loginMessage, setLoginMessage] = useState('');

	useEffect(() => {
		const onUnauthorized = () => {
			saveToken('');
			setToken('');
			setLoginMessage('管理员令牌已失效，请重新连接。');
			queryClient.clear();
		};
		window.addEventListener('cafe-admin-unauthorized', onUnauthorized);
		return () => window.removeEventListener('cafe-admin-unauthorized', onUnauthorized);
	}, [queryClient]);

	async function handleLogin(value: string): Promise<string | null> {
		try {
			await api('/status', value);
			saveToken(value);
			setToken(value);
			setLoginMessage('');
			queryClient.clear();
			return null;
		} catch (error) {
			if (error instanceof ApiError && error.status === 401) return '管理员令牌无效。';
			return errorMessage(error);
		}
	}

	function logout() {
		saveToken('');
		setToken('');
		setLoginMessage('');
		queryClient.clear();
	}

	return (
		<QueryClientProvider client={queryClient}>
			<ToastProvider>
				{token ? (
					<HashRouter>
						<AppShell onLogout={logout}>
							<Suspense fallback={<PageFallback />}>
								<Routes>
									<Route path="/" element={<Navigate to="/overview" replace />} />
									<Route path="/overview" element={<Overview token={token} />} />
									<Route path="/traffic" element={<Traffic token={token} />} />
									<Route path="/releases" element={<Releases token={token} />} />
									<Route path="/sync" element={<Sync token={token} />} />
									<Route path="*" element={<Navigate to="/overview" replace />} />
								</Routes>
							</Suspense>
						</AppShell>
					</HashRouter>
				) : (
					<Login onLogin={handleLogin} message={loginMessage} />
				)}
			</ToastProvider>
		</QueryClientProvider>
	);
}
