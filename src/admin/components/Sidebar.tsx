import { BookOpen, ChartNoAxesColumnIncreasing, Download, Folder, History, LogOut } from 'lucide-static';
import type { View } from '../router';
import { Icon } from './Icon';

const items: { view: View; label: string; icon: string }[] = [
	{ view: 'traffic', label: '下载统计', icon: ChartNoAxesColumnIncreasing },
	{ view: 'releases', label: '版本目录', icon: Folder },
	{ view: 'sync', label: '同步记录', icon: History },
];

export function Sidebar({ view, connected, onNavigate, onLogout }: {
	view: View;
	connected: boolean;
	onNavigate: (view: View) => void;
	onLogout: () => void;
}) {
	return (
		<aside class="sidebar">
			<div class="brand">
				<span class="brand-mark"><Icon svg={Download} className="brand-icon" /></span>
				<div><strong>Cafe Launcher</strong><span>下载镜像</span></div>
			</div>
			{connected && (
				<nav aria-label="管理面板">
					{items.map((item) => (
						<button
							type="button"
							key={item.view}
							aria-current={view === item.view ? 'page' : undefined}
							onClick={() => onNavigate(item.view)}
						>
							<Icon svg={item.icon} className="nav-icon" />
							{item.label}
						</button>
					))}
				</nav>
			)}
			<div class="sidebar-footer">
				<a href="/docs" target="_blank" rel="noopener"><Icon svg={BookOpen} className="nav-icon" />API 文档</a>
				{connected && <button type="button" onClick={onLogout}><Icon svg={LogOut} className="nav-icon" />退出管理</button>}
			</div>
		</aside>
	);
}
