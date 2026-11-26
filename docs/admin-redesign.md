# 管理面板重设计方案

> 状态：原型评审通过，已接入真实 API、替换生产面板，并通过 Playwright + axe 冒烟
> 日期：2026-11-27
> 范围：管理面板前端重做（视觉 + 信息架构 + 技术栈）；管理 API、公开 API、同步核心与鉴权机制保持不变。

## 1. 目标与边界

### 1.1 目标

把管理面板从「报表页」变成「巡检台」：打开后一分钟内回答三个问题。

1. 现在能不能下载？
2. 今天流量怎么样？
3. 有没有同步错误或待处理版本？

优先级：巡检效率 > 视觉完成度 > 新功能。所有页面围绕「快速确认状态、必要时下钻」设计。

### 1.2 非目标

- 不新增管理 API、不改变公开 API 与 URL 形状。
- 不改变 GitHub → R2 同步核心、不可变校验与同步锁。
- 不改变 Bearer + `sessionStorage` 鉴权；会话 Cookie / CSRF 作为后续独立事项。
- 本轮不做暗色模式切换，只预留 token。
- 本轮不做 CI、不做完整时区 E2E 矩阵、不做视觉回归。
- 仅中文、仅常青浏览器、仅亮色。

## 2. 已确认决策

| # | 决策 | 结论 |
| --- | --- | --- |
| 1 | 第一目标 | 巡检效率优先，视觉顺带升级 |
| 2 | 改造深度 | 换皮 + 重做信息架构；管理 API 尽量不动 |
| 3 | 交付方式 | 设计文档 → 可点击原型 → 分阶段开发 → 一次性替换 |
| 4 | 使用者 | 单人管理员，桌面优先，手机可读/可复制/可手动同步 |
| 5 | 视觉方向 | 中性现代 SaaS，浅色、无衬线、卡片化 |
| 6 | 品牌色 | 纯黑白灰，无品牌色；红/琥珀/绿只承担状态语义 |
| 7 | 技术栈 | React + Vite + TypeScript + Tailwind + shadcn/ui + TanStack Query + Recharts + React Router |
| 8 | 导航 | 四项：总览 / 流量 / 版本 / 同步；总览默认 |
| 9 | 总览 | 健康优先：健康横幅 + 4 KPI + 14 天趋势 + 最近同步 + 最新版本 + Top 5 文件 |
| 10 | 数据获取 | 前端并行调用现有 `/status`、`/stats`、`/releases`、`/sync/history`，不改后端 |
| 11 | 鉴权 | 保持 Bearer + `sessionStorage`，只重做登录页视觉 |
| 12 | 原型 | 新栈可点击原型，mock 数据，本地运行；确认后接真实 API |
| 13 | 测试 | Playwright 冒烟 + axe；保留 workerd / Vitest |
| 14 | 上线 | 一次性替换；preview 验证；回滚用上一版 Worker |
| 15 | 视觉 token | 10–12px 卡片圆角、弱阴影、38–40px 表格行高、36px 控件、系统字体栈 |
| 16 | 图表 | 面积图（黑线 + 浅灰填充）、指标切换、隐藏数据表 |
| 17 | 反馈 | 首屏骨架屏；持续错误内联条；复制/导出/同步成功 toast |
| 18 | 列表范式 | 版本与同步都用表格 + 可展开行 |
| 19 | 响应式 | 桌面完整；<1024px 侧栏抽屉；<768px KPI 2×2、表格横滚 |

## 3. 信息架构与路由

```text
/v1/admin
  #/overview              总览（默认）
  #/traffic               流量
    ?days=30&table=files&page=1&metric=requests
    &tag=...&file=...&sort=...&order=desc
  #/releases              版本
    ?q=...
  #/sync                  同步
```

- 继续使用 hash 路由，不给 Worker 增加 SPA fallback。
- 登录作为门禁：未登录时仍保留当前 hash，登录成功后直接进入目标页。
- 侧栏四个一级入口；页头承载当前页标题、时区说明与主要操作。
- 页面切换不重置流量页的 URL 状态；刷新、前进/后退、分享链接都能恢复。
- 页面标题：
  - 总览 · Cafe Launcher 下载镜像
  - 流量 · Cafe Launcher 下载镜像
  - 版本 · Cafe Launcher 下载镜像
  - 同步 · Cafe Launcher 下载镜像

## 4. 视觉系统

### 4.1 色板

| Token | 值 | 用途 |
| --- | --- | --- |
| `canvas` | `#F7F7F8` | 页面背景 |
| `surface` | `#FFFFFF` | 卡片、侧栏、表格 |
| `ink` | `#0A0A0A` | 主文字、主按钮背景 |
| `muted` | `#666666` | 次要文字、标签 |
| `subtle` | `#707070` | 占位、图标、辅助标签 |
| `line` | `#E5E5E5` | 边框、分隔线 |
| `line-strong` | `#D4D4D4` | 输入框、强调边框 |
| `success` | `#15803D` | 正常、完整同步 |
| `warning` | `#B45309` | 进行中、待处理 |
| `danger` | `#B91C1C` | 错误、失败 |

规则：

- 界面本身不使用品牌色；红色/琥珀/绿色只出现在状态点、徽标、提示条、错误序列与涨跌指示。
- 主按钮黑底白字；次按钮白底黑字 + 边框；链接黑色下划线；焦点为 2px 黑色描边。
- 图表主序列黑色，填充为 `rgba(10, 10, 10, 0.10)` 渐变到透明；网格 `#E5E5E5`，坐标文字 `#737373`。
- 选中导航：浅灰背景 + 黑色文字 + 左侧 2px 黑色指示条。

### 4.2 字体

- 系统字体栈：`"Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`。
- 不使用衬线字体；不用 Web Font，避免字体请求与 CSP 变更。
- 数字统一 `font-variant-numeric: tabular-nums`。
- 字号：
  - 页面标题 24px / 600
  - 卡片标题 15px / 600
  - 正文 14px / 400
  - 辅助文字 12–13px / 400
  - KPI 数字 28–32px / 600
  - 品牌字标 15px / 600

### 4.3 间距、圆角、阴影

- 间距基数 4px；常用 8 / 12 / 16 / 20 / 24 / 32。
- 卡片圆角 12px；按钮与输入框 8px；徽标全圆角。
- 卡片：1px 边框 + `0 1px 2px rgba(0,0,0,0.04)`；不使用大面积阴影。
- 表格行高 38–40px；控件高度 36px。
- 页面内容最大宽度 1440px；桌面内边距 28–32px；移动端 16px。

### 4.4 动效

- 仅使用 120–160ms 的透明度/背景色过渡。
- 骨架屏使用 1.4s 的柔和脉冲。
- 尊重 `prefers-reduced-motion: reduce`，关闭非必要动画。

## 5. 页面规格

### 5.1 总览 `#/overview`

**页头**

- 标题「总览」；副标题「镜像健康、今日流量与最近同步 · 时区 Asia/Shanghai」。
- 操作：刷新（图标按钮）、立即同步（主按钮，同步中禁用并显示进度文案）。

**健康横幅**

- 三种状态：
  - 正常：绿色点 +「镜像运行正常」+「最近同步 12 分钟前 · 3 个版本已就绪」。
  - 进行中：琥珀点 +「同步进行中」+ 当前批次信息。
  - 异常：红点 +「最近一轮同步有 N 项错误」+ 待处理版本数 +「查看同步记录」链接。
- 右侧显示最近同步时间与「查看」链接，可进入同步页（键盘可达）。

**KPI 行（4 项）**

1. 今日请求
2. 今日完整下载
3. 今日流量
4. 错误率

每张卡片：标签、主数字、较昨日变化、7 天迷你柱状趋势。变化使用绿色/红色文字，箭头图标辅助。

**主网格（12 栏）**

- 8 栏：14 天趋势卡。标题「流量趋势」，副标题「最近 14 天 · Asia/Shanghai」；指标切换（请求 / 下载 / 流量 / 错误）；面积图；右上角显示当前指标合计；底部「查看流量明细 →」。
- 4 栏：最近同步卡。状态徽标、触发方式、开始/结束时间、耗时、上传文件、待处理版本、元数据来源；有错误时展示前 2 条错误；底部「查看同步记录 →」。

**底部网格（2 栏）**

- 最新版本卡：tag、稳定/预发布徽标、发布时间、镜像时间、文件数、总体积、前 3 个文件名；操作「查看版本目录 →」「复制最新链接」。
- Top 5 文件卡：文件名、版本、完整下载、流量；操作「查看全部 →」（跳到流量页并带排序）。

**页脚说明**

- 「统计按本地自然日聚合 · 完整下载按 GET 200 计数 · 流量为声明字节」。

### 5.2 流量 `#/traffic`

**页头**

- 标题「流量」；副标题「按 Asia/Shanghai 本地自然日聚合 · 2026-10-29 至 2026-11-27」。
- 操作：周期选择（7 天 / 30 天 / 90 天 / 自定义 1–90）、刷新、导出 CSV。

**KPI 行（5 项）**

- 请求量、完整下载、响应流量、错误请求、平均处理耗时。
- 数据来自 `/stats` 的 `summary` 与 `downloads`。

**趋势卡**

- 全宽面积图；指标切换；支持键盘左右切换选中日期；`aria-live` 输出选中日期与值；隐藏数据表。
- `dataSince` 之前的日期显示为「无数据」，不参与合计。

**表格卡**

- 标签页：文件统计 / 请求明细。
- 工具栏：文件名搜索、版本筛选、查询、清除；结果数量。
- 文件表列：文件名、版本、完整下载、下载流量。
- 请求表列：日期、文件名、HTTP、请求量、响应流量、耗时合计、路由、版本、方法、来源。
- 服务端分页（每页 20）、排序白名单、`aria-sort`、粘性表头、横向滚动提示。
- 页脚：第 X–Y 条 / 共 N 条；上一页 / 下一页；页码。

**CSV 导出**

- 使用当前筛选、排序、时区与表格类型；令牌只在 Authorization 头。
- 超过 10,000 行时显示服务端返回的总数与缩小筛选建议。

### 5.3 版本 `#/releases`

**页头**

- 标题「版本」；副标题「已校验的镜像文件、大小与校验值 · 时区 Asia/Shanghai」。
- 操作：搜索框（版本号或文件名）、刷新。

**汇总行**

- 「3 个版本 · 9 个文件 · 最近镜像 2026-11-27 08:15」。

**版本表**

- 列：版本、渠道、发布时间、镜像时间、文件数、总体积、操作。
- 行可展开：展开后显示文件子表。
- 文件子表列：文件名、大小、SHA-256（截断 + 复制）、操作（复制链接、复制校验值）。
- 搜索命中版本号时展开该版本全部文件；命中文件名时只显示匹配文件并自动展开。
- 复制成功用 toast；剪贴板不可用时回退为可选中文本提示。

### 5.4 同步 `#/sync`

**页头**

- 标题「同步」；副标题「同步批次、待处理版本与错误详情 · 时区 Asia/Shanghai」。
- 操作：刷新、立即同步（主按钮）。

**最近一轮卡**

- 状态徽标（完成 / 待续传 / 有错误 / 进行中）。
- 触发方式、开始时间、结束时间、耗时、上传文件、上传体积、元数据来源。
- 就绪版本、待处理版本以标签形式展示。
- 错误列表：版本 + 错误信息；最多展示全部，可滚动。
- 进行中显示进度条或脉冲状态；手动同步按钮禁用。

**历史表**

- 列：结束时间、触发方式、状态、上传文件、待处理、耗时、详情。
- 行可展开：开始时间、上传体积、元数据来源、就绪/待处理版本、错误详情。
- 最多 20 轮，来自 `/sync/history`。
- 页面可见且 `active` 或正在手动同步时，每 15 秒轮询。

### 5.5 登录

- 全屏居中卡片，背景为 `canvas` + 细点阵。
- 黑色方形品牌标记 + 「Cafe Launcher / 下载镜像」。
- 标题「管理面板」；说明「输入管理员令牌以查看流量、版本与同步状态」。
- 令牌输入（password）、连接按钮、内联错误。
- 令牌存 `sessionStorage`；401 清除令牌并回到登录。
- 登录成功后令牌存 `sessionStorage`；任意 API 返回 401 时清 token 并回到登录页。

## 6. 组件清单

| 组件 | 说明 |
| --- | --- |
| `AppShell` | 侧栏 + 移动端顶栏 + 主内容区 + 跳过链接 |
| `Sidebar` | 品牌、四项导航、API 文档、退出 |
| `MobileNav` | 抽屉式导航，Esc 关闭，遮罩点击关闭 |
| `PageHeader` | 标题、副标题、右侧操作区，移动端堆叠 |
| `Button` / `IconButton` | primary / secondary / ghost / outline；sm / md / icon |
| `Card` | 12px 圆角、1px 边框、弱阴影 |
| `KpiCard` | 标签、数字、变化、迷你趋势 |
| `StatusBadge` | success / warning / danger / neutral + 状态点 |
| `Alert` | 内联错误/警告/信息，`role="alert"` |
| `EmptyState` | 图标、标题、说明、下一步操作 |
| `Skeleton` | 卡片、图表、表格骨架 |
| `SegmentedControl` | 指标切换、周期切换 |
| `PeriodPicker` | 7/30/90 + 自定义输入 |
| `FilterBar` | 文件名、版本、查询、清除 |
| `SortableHeader` | 排序按钮 + `aria-sort` |
| `DataTable` | 粘性表头、横向滚动、空态、分页脚注 |
| `Pagination` | 上一页/下一页、页码、范围 |
| `TrendChart` | Recharts 面积图 + 指标切换 + 隐藏数据表 |
| `Sparkline` | KPI 卡内 7 天迷你柱状图 |
| `CopyButton` | 复制并 toast，失败回退 |
| `ExpandableRow` | 版本/同步历史展开行 |
| `LoginForm` | 令牌输入、校验、错误 |
| `Toaster` | 自定义 ToastProvider（Tailwind + `aria-live`）；正式迁移可替换为 Sonner |

## 7. 数据层

### 7.1 现有接口映射

| 页面 | 查询 |
| --- | --- |
| 总览 | `/status`（4 个查询之一）、`/stats?days=14&table=files&limit=5&sort=downloads&order=desc`、`/releases`、`/sync/history` |
| 流量 | `/stats?days=&tz=&table=&limit=20&offset=&sort=&order=&tag=&file=` |
| 流量导出 | `/stats/export?days=&tz=&table=&sort=&order=&tag=&file=` |
| 版本 | `/releases` |
| 同步 | `/sync/history`、`POST /sync` |

- 总览的「今日」取 `daily` 最后一项；「较昨日」取倒数第二项。
- 错误率 = `rejectedOrFailedRequests / requests`，除零返回 0。
- 管理面板页面与 API 请求不写入统计桶；`readStatistics` 同时排除 `admin` / `admin_page` 路由，避免面板自身访问污染趋势、请求明细与 Top 文件。
- 最新版本取 `/releases.releases[0]`；总体积为文件大小之和。
- Top 5 直接使用 `/stats` 的文件行。
- 所有时间按浏览器 IANA 时区格式化；统计日期字符串不再二次时区转换。

### 7.2 TanStack Query

| Query key | 数据 | 刷新策略 |
| --- | --- | --- |
| `['status']` | 最近同步状态 | 30s stale；窗口聚焦刷新 |
| `['stats', params]` | 统计响应 | 30s stale；筛选变化重新请求 |
| `['releases']` | 版本目录 | 60s stale |
| `['sync-history']` | 同步历史 | 15s stale；active 时 15s 轮询 |

手动同步通过 mutation 执行，不单独缓存结果；成功后 invalidate 统计、状态、版本与同步历史。

- 首次加载显示骨架屏；参数变化使用 `placeholderData: keepPreviousData`，避免整页闪烁。
- 401 统一清除令牌并回到登录，其他错误映射为中文内联提示。

### 7.3 API 适配层

- 保留现有 `api` / `apiCsv` 封装思路：Bearer、`cache: 'no-store'`、`redirect: 'error'`、错误信封解析。
- 页面只依赖 `src/admin/lib/api.ts` 适配层；原型阶段的 mock 模块已移除，改为真实管理 API。
- 类型继续来自 `src/contracts.ts` 的 `import type`，zod 运行时不进浏览器包。

## 8. 状态与可访问性

### 8.1 状态

- **加载**：首次加载用骨架屏；后台刷新用顶部细进度条或局部透明度，不清空已有数据。
- **空**：说明为什么空 + 下一步动作（清除筛选、立即同步、查看文档）。
- **错误**：持续错误用内联 `Alert`，提供重试；瞬时成功用 toast。
- **401**：清除令牌，显示登录页并提示「管理员令牌已失效」。
- **同步中**：按钮禁用、状态徽标脉冲、历史/总览轮询。

### 8.2 可访问性

- 跳过链接、主内容 `tabIndex={-1}`、路由切换后焦点移到主标题。
- 侧栏 `aria-current="page"`；移动端抽屉 `aria-modal`，Esc 关闭。
- 表格 `caption`、`scope`、`aria-sort`；排序按钮可键盘操作。
- 图表 `role="img"` + `aria-label` + 隐藏数据表；支持左右方向键切换日期。
- toast 使用 `aria-live`；错误 `role="alert"`。
- 所有图标按钮有 `aria-label`；复制按钮有可见或可读的反馈。
- 对比度满足 WCAG AA；焦点样式始终可见。
- 尊重 `prefers-reduced-motion`。

## 9. 响应式

| 断点 | 行为 |
| --- | --- |
| ≥1280px | 固定侧栏；总览 12 栏；KPI 4 列；表格全列 |
| 1024–1279px | 固定侧栏；总览 KPI 2×2；主网格单列 |
| 768–1023px | 顶部导航 + 抽屉；KPI 2×2；图表高度 240px |
| <768px | 单列；页头操作堆叠；表格横向滚动；toast 全宽 |

- 移动端保证：查看 KPI/趋势、搜索版本、复制链接/校验值、手动同步。
- 不追求移动端复杂筛选的顺手程度。

## 10. 技术迁移

### 10.1 依赖变化

新增：

- `react`、`react-dom`、`react-router-dom`
- `@tanstack/react-query`
- `recharts`
- `lucide-react`
- `tailwindcss`、`@tailwindcss/vite`
- `@vitejs/plugin-react`
- `class-variance-authority`、`clsx`、`tailwind-merge`
- `@radix-ui/react-slot`（shadcn 风格 Button 的 `asChild`）

已移除：

- `preact`、`@preact/preset-vite`
- `chart.js`
- `lucide-static`

### 10.2 构建

- Vite 配置改为 React + Tailwind 插件；继续 `root: 'src/admin'`、`base: '/v1/admin/assets/'`、`outDir: '../../dist/admin'`。
- `scripts/build-admin.mjs` 不改协议：收集 JS/CSS，生成 `src/generated/adminAssets.ts`。
- 已用 `React.lazy` 按路由拆包；`scripts/build-admin.mjs` 的资产收集协议不变。
- JS 预算：≤300KB gzip（首屏可更低）。
- 严格 CSP 已通过生产构建验证；Radix/Recharts 未触发 CSP 违规，无需放宽 `style-src` 或 `script-src`。

### 10.3 目录迁移

```text
src/admin/                 # 已替换的生产面板
  index.html
  main.tsx
  app.tsx                  # 路由 + QueryClient + 登录门禁 + 401 处理
  styles.css
  components/
    ui.tsx                 # Button / Card / Input / Badge / Table / Skeleton / Alert
    shell.tsx              # AppShell / Sidebar / MobileNav / PageHeader
    data.tsx               # KpiCard / TrendChart / Sparkline / Pagination / PeriodPicker
    toast.tsx              # 自定义 toast
  hooks/
    useSyncMutation.ts     # POST /sync + toast + invalidate
  pages/
    Login.tsx
    Overview.tsx
    Traffic.tsx
    Releases.tsx
    Sync.tsx
  lib/
    api.ts                 # Bearer、错误信封、CSV、statsPath
    format.ts
    routeState.ts          # URL 查询参数解析/序列化
    status.ts
    utils.ts
```

> `components` 仍按合并文件组织，后续可拆成目录；旧 Preact / Chart.js 面板已移除。

已执行：`src/admin-next` → `src/admin`，旧 Preact / Chart.js 组件与 CSS 已删除，`vite.config.mts`、`src/admin/tsconfig.json`、`package.json`、`README.md` 与 `test/admin.spec.ts` 已更新。

### 10.4 鉴权与登录

- 保持 Bearer + `sessionStorage`，键名 `cafe-mirror-admin-token`。
- 登录校验继续调用 `/status`；任意管理 API（含查询、mutation、CSV 导出）返回 401 时统一清除 token 并回到登录页。
- 登录成功后清除 QueryClient，避免旧令牌缓存泄漏到新会话。

## 11. 测试与上线

### 11.1 测试

- 保留现有 workerd 集成测试与 Vitest 纯函数测试；`test/admin.spec.ts` 已改为测试 URL 查询参数解析/序列化与格式化（当前 85 个测试）。
- 已新增 Playwright 冒烟（`npm run test:e2e`，使用本机 Edge，自动在 8788 启动本地 Worker）：
  - 登录成功/失败/退出；
  - 总览、流量、版本、同步四页渲染；
  - axe 对登录与四页做冒烟，禁止 serious/critical；
  - 375px 移动抽屉打开/关闭；
  - 1024px 与 768px 下页面无横向溢出。
- 不新增完整时区矩阵；时区逻辑已有单测覆盖。
- 已完成 `tsc`、生产构建、严格 CSP 与真实 API 冒烟；Worker 干跑打包通过。

### 11.2 上线

1. ✅ 原型评审通过，已接真实 API。
2. ✅ 分阶段开发：壳 / token / 总览、流量、版本 / 同步 / 登录、测试与清理。
3. ✅ 本地 Worker + 真实 API 冒烟；严格 CSP 与 bundle 预算已验证。
4. ✅ 一次性替换 `/v1/admin` 资源；旧面板代码保留在 git 历史。
5. 待部署：preview / 生产验证后，回滚方案为重新部署上一版 Worker。

本轮不做 CI、不做暗色切换、不改鉴权、不加新 API。

## 12. 验收清单

- [x] `/v1/admin` 登录、退出、刷新保持会话；401 回登录（真实 Worker 已验证登录成功/失败/退出）。
- [x] 总览健康横幅、4 KPI、14 天趋势、最近同步、最新版本、Top 5 均可用（真实 API 数据）。
- [x] 流量页周期/筛选/tab/排序/分页/CSV 全部可用；URL 可分享（真实 API 筛选/CSV 已验证）。
- [x] 版本页搜索、展开、复制链接与校验值可用。
- [x] 同步页最近一轮、历史、展开详情、手动同步与轮询可用（手动同步未对生产 GitHub 触发）。
- [x] 单色视觉成立；状态色只用于语义；无衬线、卡片、密度符合 token。
- [x] 1024 / 768 / 375 宽度下无横向溢出；表格可滚动；导航可打开（Playwright 已验证 1024/768 无溢出、375 抽屉）。
- [x] 键盘可达；图表有隐藏数据表；axe 无 serious/critical（Playwright + axe 通过）。
- [x] `tsc`、现有测试、Playwright 冒烟全绿；JS ≤300KB gzip。
- [x] 严格 CSP 不变；无内联 script/style 注入问题。
- [x] 公开 API、同步核心、鉴权行为无变化（现有 workerd 测试全部通过）。

## 13. 风险与缓解

| 风险 | 缓解 |
| --- | --- |
| Radix/Recharts 与严格 CSP 冲突 | ✅ 已用真实 Worker + 严格 CSP 验证，无需放宽 |
| React + UI 库导致包体膨胀 | ✅ 路由级拆包；首屏 109.71KB gzip，图表 chunk 120.53KB gzip |
| Recharts 可访问性不足 | `role="img"` + 隐藏数据表 + 键盘切换（已实现） |
| 原型与真实 API 偏差 | ✅ 页面只依赖 `lib/api.ts`，类型来自 `contracts.ts`，真实 API 冒烟通过 |
| 迁移期间两套面板并存 | ✅ 旧面板已删除；git 历史可回溯 |
| 系统字体跨平台差异 | 使用中文系统栈；数字 tabular-nums；不做像素级视觉回归 |
| Playwright 增加维护成本 | 只做关键路径冒烟 + axe，不做完整矩阵；使用本机 Edge，不下载浏览器 |

## 14. 实施说明

- 位置：`src/admin/`（原型曾位于 `src/admin-next/`，评审后迁入）。
- 启动：`npm run dev`（Worker `8787` + Vite `5173`），或直接访问 Worker 的 `/v1/admin`。
- 登录：本地用 `.dev.vars` 的 `ADMIN_TOKEN`，或 `wrangler dev --var ADMIN_TOKEN:test-token`。
- 数据：真实管理 API；原型 mock 与演示状态切换已移除。
- 部署：`npm run deploy` 会通过 `predeploy` 重建面板并随 Worker 发布。

## 附录 A：现有接口与字段

| 接口 | 用途 |
| --- | --- |
| `GET /v1/admin/status` | 最近同步结果或 `not_started` |
| `GET /v1/admin/stats` | 汇总、每日序列、分页文件/请求表 |
| `GET /v1/admin/stats/export` | 当前筛选 CSV |
| `GET /v1/admin/releases` | 已校验版本目录 |
| `GET /v1/admin/sync/history` | 最近 20 轮 + active |
| `POST /v1/admin/sync` | 有界手动同步 |

关键字段：

- `StatsResponse.summary`：`requests`、`declaredResponseBytes`、`rejectedOrFailedRequests`、`averageHandlerMs`。
- `StatsResponse.downloads`：完整下载数。
- `StatsResponse.daily[]`：`day`、`requests`、`declaredResponseBytes`、`rejectedOrFailedRequests`、`downloads`、`handlerMs`。
- `StatsResponse.rows`：`total`、`limit`、`offset`、`sort`、`order`、`items`。
- `CatalogResponse.releases[]`：`tag`、`prerelease`、`publishedAt`、`mirroredAt`、`files[]`。
- `SyncHistory.active`、`runs[]`：`startedAt`、`finishedAt`、`uploaded`、`uploadedBytes`、`ready`、`pending`、`errors`、`trigger`、`metadataSource`。

## 15. 实施验证结果（2026-11-27）

- `npm run typecheck` 通过（根、test、`src/admin` 三段）；`npm test` 通过（87 个测试）。
- `npm run build:ui` 通过：12 个面板资源，HTML 697 字节；`npx wrangler deploy --dry-run` 通过，Worker 总上传 1910.33 KiB / gzip 435.14 KiB。
- 面板体积：入口 JS 109.71KB gzip（React / Router / Query / 壳），图表共享 chunk 120.53KB gzip（Recharts），页面 chunk 3.01–4.44KB gzip，CSS 6.84KB gzip；低于 300KB 预算。
- 真实 Worker + 严格 CSP（`default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`）下加载登录、总览、流量、版本、同步；控制台无 CSP 违规，Recharts tooltip 正常。
- 真实 API 冒烟：登录成功/失败/退出、总览真实数据、流量筛选与 CSV 导出、版本目录展开、同步历史；`/v1/admin/stats`、`/releases`、`/sync/history`、`/status` 均返回 200。
- Playwright 4 个测试通过：桌面登录/四页/axe、无效令牌登录、375 移动抽屉、1024/768 无横向溢出；axe 无 serious/critical。
- Lighthouse：总览 Accessibility 1.0、Best Practices 1.0；版本页 Accessibility 0.96（仅 target-size 提示）、Best Practices 1.0。SEO 0.6 来自管理页 `noindex` 与 dev server 的 `robots.txt`，不是本轮目标。
- 待做：生产部署与 preview 验证。

## 附录 B：管理面板文件清单

```text
src/admin/
  index.html
  main.tsx
  app.tsx
  styles.css
  tsconfig.json
  components/
    ui.tsx
    shell.tsx
    data.tsx
    toast.tsx
  hooks/
    useSyncMutation.ts
  pages/
    Login.tsx
    Overview.tsx
    Traffic.tsx
    Releases.tsx
    Sync.tsx
  lib/
    api.ts
    format.ts
    routeState.ts
    status.ts
    utils.ts
```

> 组件仍按合并文件组织，后续可拆成目录。
