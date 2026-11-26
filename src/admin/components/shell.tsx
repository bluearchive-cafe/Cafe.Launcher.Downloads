import {
	BarChart3, BookOpen, Download, History, LayoutDashboard, LogOut, Menu, Package, X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { cn } from '../lib/utils';
import { Button, Separator } from './ui';

const navItems = [
	{ to: '/overview', label: '总览', icon: LayoutDashboard },
	{ to: '/traffic', label: '流量', icon: BarChart3 },
	{ to: '/releases', label: '版本', icon: Package },
	{ to: '/sync', label: '同步', icon: History },
];

function Brand({ compact = false }: { compact?: boolean }) {
	return (
		<Link to="/overview" className="flex min-w-0 items-center gap-2.5 rounded-lg">
			<span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-ink text-white">
				<Download className="size-4" aria-hidden="true" />
			</span>
			<span className="min-w-0">
				<span className="block truncate text-[15px] font-semibold leading-5 tracking-tight">Cafe Launcher</span>
				<span className="block text-[11px] leading-4 text-muted">{compact ? '管理面板' : '下载镜像管理'}</span>
			</span>
		</Link>
	);
}

function NavItems({ onNavigate }: { onNavigate?: () => void }) {
	return (
		<nav className="grid gap-0.5" aria-label="管理面板">
			{navItems.map((item) => {
				const Icon = item.icon;
				return (
					<NavLink
						key={item.to}
						to={item.to}
						onClick={onNavigate}
						className={({ isActive }) => cn(
							'relative flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors',
							isActive
								? 'bg-neutral-100 font-medium text-ink'
								: 'text-muted hover:bg-neutral-50 hover:text-ink',
						)}
					>
						{({ isActive }) => (
							<>
								{isActive && <span className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-ink" aria-hidden="true" />}
								<Icon className={cn('size-4', isActive ? 'text-ink' : 'text-muted')} aria-hidden="true" />
								{item.label}
							</>
						)}
					</NavLink>
				);
			})}
		</nav>
	);
}

function SidebarContent({
	onLogout,
	onNavigate,
}: {
	onLogout: () => void;
	onNavigate?: () => void;
}) {
	return (
		<div className="flex h-full flex-col px-3 py-4">
			<NavItems onNavigate={onNavigate} />
			<div className="mt-auto grid gap-2 pt-4">
				<Separator />
				<a
					href="/docs"
					target="_blank"
					rel="noopener"
					className="flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm text-muted transition-colors hover:bg-neutral-50 hover:text-ink"
				>
					<BookOpen className="size-4" aria-hidden="true" />
					API 文档
				</a>
				<button
					type="button"
					onClick={onLogout}
					className="flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm text-muted transition-colors hover:bg-neutral-50 hover:text-ink"
				>
					<LogOut className="size-4" aria-hidden="true" />
					退出管理
				</button>
			</div>
		</div>
	);
}

function MobileDrawer({
	open,
	onClose,
	onLogout,
}: {
	open: boolean;
	onClose: () => void;
	onLogout: () => void;
}) {
	useEffect(() => {
		if (!open) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') onClose();
		};
		document.addEventListener('keydown', onKeyDown);
		return () => document.removeEventListener('keydown', onKeyDown);
	}, [open, onClose]);

	if (!open) return null;
	return (
		<div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="管理导航">
			<button
				type="button"
				className="absolute inset-0 bg-black/25 animate-fade-in"
				aria-label="关闭导航"
				onClick={onClose}
			/>
			<div className="absolute inset-y-0 left-0 flex w-[280px] max-w-[86vw] flex-col border-r border-line bg-surface shadow-2xl animate-slide-in">
				<div className="flex items-center justify-between px-4 pt-4">
					<Brand compact />
					<Button variant="ghost" size="icon-sm" aria-label="关闭导航" onClick={onClose}>
						<X className="size-4" />
					</Button>
				</div>
				<div className="min-h-0 flex-1">
					<SidebarContent onLogout={onLogout} onNavigate={onClose} />
				</div>
			</div>
		</div>
	);
}

export function AppShell({ children, onLogout }: { children: ReactNode; onLogout: () => void }) {
	const [drawerOpen, setDrawerOpen] = useState(false);
	const location = useLocation();

	useEffect(() => {
		const titles: Record<string, string> = {
			'/overview': '总览',
			'/traffic': '流量',
			'/releases': '版本',
			'/sync': '同步',
		};
		const title = titles[location.pathname] ?? '管理面板';
		document.title = `${title} · Cafe Launcher 下载镜像`;
		document.getElementById('main')?.focus({ preventScroll: true });
	}, [location.pathname]);

	return (
		<div className="min-h-screen bg-canvas">
			<aside className="fixed inset-y-0 left-0 z-30 hidden w-[240px] flex-col border-r border-line bg-surface lg:flex">
				<div className="px-4 pb-5 pt-4">
					<Brand />
				</div>
				<div className="min-h-0 flex-1">
					<SidebarContent onLogout={onLogout} />
				</div>
			</aside>

			<header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur lg:hidden">
				<Button variant="ghost" size="icon-sm" aria-label="打开导航" onClick={() => setDrawerOpen(true)}>
					<Menu className="size-4" />
				</Button>
				<Brand compact />
				<span className="w-8 shrink-0" aria-hidden="true" />
			</header>

			<MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} onLogout={onLogout} />

			<div className="lg:pl-[240px]">
				<main
					id="main"
					tabIndex={-1}
					className="mx-auto w-full max-w-[1480px] px-4 py-5 outline-none sm:px-6 lg:px-8 lg:py-7"
				>
					{children}
				</main>
			</div>
		</div>
	);
}

export function PageHeader({
	title,
	description,
	actions,
}: {
	title: string;
	description?: ReactNode;
	actions?: ReactNode;
}) {
	return (
		<header className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
			<div className="min-w-0">
				<h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
				{description && <p className="mt-1 text-xs leading-relaxed text-muted">{description}</p>}
			</div>
			{actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
		</header>
	);
}
