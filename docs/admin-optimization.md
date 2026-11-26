# 管理面板与统计 API 优化方案

> 后续：管理面板已于 2026-11-27 重新设计并替换为 React 面板，见 [`docs/admin-redesign.md`](./admin-redesign.md)；Playwright + axe 已接入，CI 仍待做。本文件保留为上一轮优化记录。
>
> 状态：Phase 1–2 已实施；Phase 3（Playwright/CI）部分完成
> 日期：2026-11-26
> 范围：管理面板、`/v1/admin` API、统计写入与读取。公开下载/目录 API 与同步核心保持不变。

## 1. 目标与边界

### 1.1 目标（按优先级）

1. **可维护性**：把约 48K 字符的内嵌 HTML/CSS/JS 拆成可类型检查、可测试的前端工程；API 契约单一事实源。
2. **数据展示**：服务端分页/排序、总数、自定义 1–90 天、图表指标切换、平均处理耗时、CSV 导出。
3. **时区正确性**：统计按访问者浏览器时区展示与聚合；用 15 分钟桶保证任意 IANA 时区的日界精确；旧 UTC 日数据归档。
4. **成本与可靠性**：本轮只记录指标与保留策略，不更换存储设施；生产数据量化后再决定是否降采样或迁移。

### 1.2 非目标 / 硬边界

- 公开 `/v1/releases`、`/v1/downloads/...`、鉴权、限流、URL 形状不变。
- GitHub → R2 的同步核心、不可变校验、同步锁不变。
- 继续使用单 Cloudflare Worker + R2 + D1；不新增 KV、Queues、Analytics Engine、Durable Objects。
- 管理鉴权继续使用 Bearer + `sessionStorage`；会话 Cookie / CSRF 作为后续安全硬化项。
- 仅中文界面、仅常青浏览器、仅浅色主题；不引入 i18n 或主题系统。
- 本轮不引入 CI；构建与测试通过 npm 脚本接入，CI 作为后续阶段。
- 当前工作区未提交的 UI 改动（图表键盘交互、横向滚动提示、429 过滤等）视为基线，先收尾提交，再开始重构。

## 2. 已确认决策

| # | 决策 | 结论 |
| --- | --- | --- |
| 1 | 主目标 | 可维护性优先，其次数据展示；成本/可靠性先量化 |
| 2 | 范围 | 管理面板、管理 API、统计读写；公开 API 与同步核心冻结 |
| 3 | 平台 | 单 Worker + D1/R2；允许前端构建；不新增运行时设施 |
| 4 | 兼容性 | 公开 API 冻结；管理 API 可与面板、脚本、README、OpenAPI 同步演进 |
| 5 | 交付方式 | 先方案，确认后小步实施；现有 WIP 为基线 |
| 6 | 前端栈 | Vite + Preact + TSX；产物内嵌为生成模块，Worker 自托管 |
| 7 | URL 状态 | hash 路由 + 查询参数，刷新/前进后退/分享可用 |
| 8 | 类型契约 | 共享 zod schema，前端 type-only `z.infer` |
| 9 | 前端测试 | Playwright E2E + Vitest 纯函数单测 + axe 冒烟 |
| 10 | 分页 | `limit`/`offset` + 总数 + 排序白名单 |
| 11 | 展示范围 | 平均耗时、指标切换、自定义 1–90 天、CSV 全量导出 |
| 12 | 错误契约 | 管理 API 使用 `{ error: { code, message } }`；公开 API 不变 |
| 13 | 鉴权 | 保持 Bearer + `sessionStorage` |
| 14 | 时区 | 跟随浏览器 IANA 时区；`tz` 可选，默认 UTC |
| 15 | 存储粒度 | 15 分钟桶；90 天窗口精确；写入仍为每请求一次 UPSERT |
| 16 | 图表 | Chart.js，保留柱状，指标切换，隐藏数据表补偿可访问性 |
| 17 | 历史数据 | 旧 `traffic_daily` 归档，新表从切换日从零开始 |
| 18 | 保留期 | 细粒度桶保留 92 天，每日清理；归档表不动 |
| 19 | 构建/测试 | npm `pre*` 钩子；生成物不入库；暂不加 CI |

## 3. 现状与问题

### 3.1 现状

- **路由**：Hono + Chanfana；公开 `/v1/{health,releases,downloads}`，管理 `/v1/admin/{status,stats,releases,sync/history,sync}`，`/v1` 前缀与无前缀别名并存。
- **统计写入**：`requestAudit` 对每个请求执行一次 D1 UPSERT，写入 `traffic_daily(day, route, tag, file, method, source, status)`，累计 `requests`、`response_bytes`、`handler_ms`；失败只记录 `statistics_write_failed`。
- **统计读取**：一个 D1 batch 执行三条 SQL（每日汇总、请求明细、文件排名），日窗口按 UTC 生成；明细最多 500 行、文件最多 200 行，前端只能在这些行内翻页。
- **管理界面**：`adminPage.ts` + `adminStyle.ts` + `adminClient.ts` 约 48K 字符，全部是 TS 字符串；原生 JS 单文件 652 行；严格 CSP；令牌在 `sessionStorage`。
- **同步状态**：R2 `_state/sync.json` 合并保存最新结果与最近 20 轮历史；锁为 R2 条件 put + 过期 metadata。
- **测试**：44 个 workerd 集成测试；前端字符串没有类型检查、lint 或浏览器测试。

### 3.2 主要问题

1. 前端单文件字符串无法类型检查、无法组件化、无法做浏览器级测试；CSS 与 DOM id 靠字符串约定。
2. 数据展示受固定上限限制，第 501 条/第 201 条以后永远看不到；错误信息靠 HTTP 状态码猜。
3. 统计日桶写死 UTC，与管理员本地日期错位；「处理耗时合计」缺少平均值入口。
4. 每次请求一次 D1 写、非下载路由也写；同步历史整对象重写；无保留策略（本轮只做保留策略，成本量化后置）。
5. 三视图各自请求，无统一快照/ETag；前端类型靠手写。

## 4. 目标架构

```
Browser (Preact SPA, Vite build)
  ├─ #/traffic?days=30&tz=Asia/Shanghai&table=files&page=2&sort=downloads
  │    └─ GET /v1/admin/stats?days=30&tz=...&table=files&limit=20&offset=20&sort=...
  │         └─ Worker: contracts.ts → readStatistics(tz, days, table, ...)
  │              └─ D1: traffic_bucket (15 分钟) + traffic_daily_utc_archive
  ├─ GET /v1/admin/stats/export?... → text/csv
  ├─ GET /v1/admin/releases, /v1/admin/sync/history（行为不变）
  └─ POST /v1/admin/sync（行为不变）

构建：Vite → src/generated/adminAssets.ts（页面/JS/CSS 字符串）→ Worker 在
      /v1/admin 与 /v1/admin/assets/* 自托管，保持严格 CSP。
```

## 5. 统计存储（D1）

### 5.1 新表：15 分钟桶

`bucket` 为 UTC epoch 秒，按 900 秒对齐。主键以 `bucket` 开头，日窗口查询走主键范围扫描。

```sql
CREATE TABLE IF NOT EXISTS traffic_bucket (
  bucket INTEGER NOT NULL,
  route TEXT NOT NULL,
  tag TEXT NOT NULL,
  file TEXT NOT NULL,
  method TEXT NOT NULL,
  source TEXT NOT NULL,
  status INTEGER NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0,
  response_bytes INTEGER NOT NULL DEFAULT 0,
  handler_ms INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, route, tag, file, method, source, status)
) WITHOUT ROWID;
```

不加二级索引：当前查询以 `bucket` 范围为主，过滤 `tag`/`file` 在范围内完成；数据量增长后再评估 `(tag, bucket)`。

### 5.2 写入路径

保持每请求一次 UPSERT，仅把 `day` 换成对齐的 `bucket`：

```ts
const bucket = Math.floor(Date.now() / 900_000) * 900; // epoch 秒

await db.prepare(`
  INSERT INTO traffic_bucket
    (bucket, route, tag, file, method, source, status, requests, response_bytes, handler_ms)
  VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  ON CONFLICT (bucket, route, tag, file, method, source, status) DO UPDATE SET
    requests = requests + 1,
    response_bytes = response_bytes + excluded.response_bytes,
    handler_ms = handler_ms + excluded.handler_ms
`).bind(
  bucket, metric.route, metric.tag, metric.file,
  metric.method, metric.source, metric.status, metric.responseBytes, metric.durationMs,
).run();
```

写入次数不变；存储按「活跃的 15 分钟桶 × 维度」增长。

### 5.3 时区日界与 DST

服务端根据请求的 `tz` 计算「本地日 → UTC 起止」列表，最多 90 行。核心步骤：

```ts
// 用 Intl 取某个瞬间在 tz 下的年月日时分秒
function partsAt(instant: number, timeZone: string) { /* formatToParts */ }

// 某个瞬间的 UTC 偏移（毫秒）
function offsetMs(instant: number, timeZone: string) {
  const p = partsAt(instant, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - instant;
}

// 本地日期 y-m-d 的 00:00 对应的 UTC 瞬间；迭代 2–4 次收敛
function localMidnightUtc(y: number, m: number, d: number, timeZone: string) {
  const target = Date.UTC(y, m - 1, d);
  let guess = target;
  for (let i = 0; i < 4; i++) {
    const next = target - offsetMs(guess, timeZone);
    if (next === guess) break;
    guess = next;
  }
  return guess;
}
```

- 对最近 `days` 个本地日生成 `{ day: 'YYYY-MM-DD', start, end }`，`end` 为下一个本地日的午夜；DST 日自然得到 23/25 小时。
- 现行 IANA 时区偏移均为 15 分钟倍数，15 分钟桶不会跨越本地午夜，因此日聚合精确。
- 极少数「午夜被跳过」的时区需要以首个属于该本地日的瞬间作为起点；实现时加测试覆盖（见 §8.3）。
- 默认 `tz=UTC`，与现有脚本兼容；面板始终传浏览器 `Intl.DateTimeFormat().resolvedOptions().timeZone`。

### 5.4 读取查询

用「本地日 → UTC 区间」CTE 与 15 分钟桶做范围 join。日期与 epoch 由服务端生成，直接内联到 SQL，避免 D1 绑定参数数量限制；`tag`/`file` 等用户输入仍用绑定参数。

**每日汇总：**

```sql
WITH days(day, start, end) AS (
  VALUES ('2026-10-28', 1793145600, 1793232000), ...
)
SELECT days.day,
  COALESCE(SUM(t.requests), 0) AS requests,
  COALESCE(SUM(t.response_bytes), 0) AS declaredResponseBytes,
  COALESCE(SUM(CASE WHEN t.status >= 400 THEN t.requests ELSE 0 END), 0) AS rejectedOrFailedRequests,
  COALESCE(SUM(CASE WHEN t.route = 'download' AND t.method = 'GET' AND t.status = 200
    THEN t.requests ELSE 0 END), 0) AS downloads,
  COALESCE(SUM(t.handler_ms), 0) AS handlerMs
FROM days
LEFT JOIN traffic_bucket t ON t.bucket >= days.start AND t.bucket < days.end
GROUP BY days.day
ORDER BY days.day;
```

**请求明细（分页）：**

```sql
WITH days(day, start, end) AS (VALUES ...)
SELECT days.day, t.route, t.tag, t.file, t.method, t.source, t.status,
  SUM(t.requests) AS requests,
  SUM(t.response_bytes) AS declaredResponseBytes,
  SUM(t.handler_ms) AS handlerMs
FROM days
JOIN traffic_bucket t ON t.bucket >= days.start AND t.bucket < days.end
WHERE (? IS NULL OR t.tag = ?)
  AND (? IS NULL OR instr(lower(t.file), lower(?)) > 0)
GROUP BY days.day, t.route, t.tag, t.file, t.method, t.source, t.status
ORDER BY <白名单排序>
LIMIT ? OFFSET ?;
```

**文件排名（分页）：**

```sql
SELECT t.tag, t.file,
  SUM(CASE WHEN t.route = 'download' AND t.method = 'GET' AND t.status = 200
    THEN t.requests ELSE 0 END) AS downloads,
  SUM(CASE WHEN t.route = 'download' AND t.method = 'GET' AND t.status = 200
    THEN t.response_bytes ELSE 0 END) AS declaredResponseBytes
FROM traffic_bucket t
WHERE t.bucket >= ? AND t.bucket < ?
  AND t.route = 'download' AND t.status <> 429
  AND (? IS NULL OR t.tag = ?)
  AND (? IS NULL OR instr(lower(t.file), lower(?)) > 0)
GROUP BY t.tag, t.file
ORDER BY downloads DESC, declaredResponseBytes DESC, t.tag, t.file
LIMIT ? OFFSET ?;
```

- 总数用同条件的 `SELECT COUNT(*) FROM (… GROUP BY …)`，与数据查询放在同一个 `db.batch`。
- 每日数组在 Worker 侧补齐零请求日；`dataSince` 之前的日期标记为「无数据」而不是 0（见 §7.8）。
- `downloader` 语义保持：完整下载 = `route='download' AND method='GET' AND status=200`；文件表排除 429；总响应流量 = GET 200/206 的声明字节。

### 5.5 分页与排序

| 参数 | 默认 | 约束 |
| --- | --- | --- |
| `table` | `files` | `files` / `requests` |
| `limit` | 20 | 1–200 |
| `offset` | 0 | ≥ 0，≤ 1,000,000 |
| `sort` | 文件 `downloads`；请求 `day` | 白名单 |
| `order` | `desc` | `asc` / `desc` |

- 请求明细排序白名单：`day`、`requests`、`declaredResponseBytes`、`handlerMs`、`status`、`tag`、`file`、`route`、`method`、`source`。
- 文件排序白名单：`downloads`、`declaredResponseBytes`、`tag`、`file`。
- 所有排序追加稳定的 tie-breaker（主键列），避免 offset 分页在数据变动时重复/漏行。
- 总数与当前页在同一个 batch 读取，减少不一致窗口。

### 5.6 保留与清理

- 细粒度桶保留 **92 天**（90 天窗口 + 2 天时区/DST 余量）。
- 每天清理一次：`DELETE FROM traffic_bucket WHERE bucket < ?`，cutoff = `now - 92d`。
- 用 R2 `_state/stats-cleanup.json` 记录上次清理日期（或 D1 元数据表），避免每 10 分钟的 Cron 重复写。
- 清理逻辑放在 scheduled handler 中，独立于同步锁；失败只记录 `statistics_cleanup_failed`，不影响同步。
- 归档表 `traffic_daily_utc_archive` 不自动清理；需要时人工导出/删除。

### 5.7 迁移与归档

采用**兼容旧 Worker 的迁移**，避免部署窗口内的写入失败：

1. `migrations/0002_traffic_bucket.sql`
   - 创建 `traffic_bucket`；保留 `traffic_daily`。
2. `migrations/0003_archive_traffic_daily.sql`
   - 创建 `traffic_daily_utc_archive`，并用 `INSERT OR IGNORE ... SELECT` 复制旧数据；**不重命名、不删除** `traffic_daily`。
   - 旧 Worker 在部署窗口内仍可正常读写；重复执行是幂等的。
3. 部署新 Worker（含新面板），验证统计、CSV、时区与保留清理。
4. 验证稳定后可手动 `DROP TABLE traffic_daily`；如需补抓部署窗口内的最后一批旧数据，可在部署后再执行一次 `INSERT OR IGNORE ... SELECT`。

迁移后 `traffic_bucket` 从零开始；面板对切换前的日期显示「无数据」，不参与汇总与图表。旧数据保留在归档表，可人工查询。

### 5.8 容量与监控

- 行数上限 = 活跃的 15 分钟桶 × 维度组合；写入次数仍是每请求一次。
- 以日均 1 万请求估算，最坏约 1 万行/天（请求稀疏时远低于 96 × 维度上限），92 天约百万行级，D1 可承受。
- 建议上线两周后执行一次只读检查：

```sql
SELECT COUNT(*) AS rows, MIN(bucket) AS oldest, MAX(bucket) AS newest FROM traffic_bucket;
```

- 若行数或库体积超出预期，再评估小时桶、缩短保留期或降采样；不在本轮提前优化。

## 6. 管理 API

### 6.1 `GET /v1/admin/stats`

查询参数：

| 参数 | 说明 |
| --- | --- |
| `days` | 1–90，默认 30；按 `tz` 的本地自然日，包含今天 |
| `tz` | IANA 时区，可选，默认 `UTC`；非法值 400 |
| `tag` | 精确匹配版本标签 |
| `file` | 文件名不区分大小写子串，最长 200 ASCII |
| `table` | `files`（默认）或 `requests` |
| `limit` / `offset` | 分页 |
| `sort` / `order` | 白名单排序 |

响应（`table=files` 示例）：

```json
{
  "window": "30 calendar days in Asia/Shanghai including today",
  "timeZone": "Asia/Shanghai",
  "period": { "from": "2026-10-28", "through": "2026-11-26", "days": 30 },
  "dataSince": "2026-11-27",
  "filters": { "tag": null, "file": null },
  "byteMetric": "Declared response bytes for GET 200/206; not confirmed delivered bytes",
  "downloadMetric": "Completed full-file GET 200 responses, including edge cache hits",
  "summary": {
    "requests": 1234,
    "declaredResponseBytes": 567890,
    "rejectedOrFailedRequests": 12,
    "averageHandlerMs": 18
  },
  "downloads": 987,
  "daily": [
    { "day": "2026-10-28", "requests": 0, "declaredResponseBytes": 0,
      "rejectedOrFailedRequests": 0, "downloads": 0, "handlerMs": 0 }
  ],
  "table": "files",
  "rows": {
    "total": 42,
    "limit": 20,
    "offset": 0,
    "sort": "downloads",
    "order": "desc",
    "items": [
      { "tag": "v1.2.3", "file": "Cafe.Launcher_...exe", "downloads": 10,
        "declaredResponseBytes": 123456 }
    ]
  }
}
```

- `table=requests` 时 `rows.items` 为请求明细对象（`day`、`route`、`tag`、`file`、`method`、`source`、`status`、`requests`、`declaredResponseBytes`、`handlerMs`）。
- `averageHandlerMs = round(sum(handler_ms) / sum(requests))`，无请求时为 0；明细仍提供 `handlerMs` 合计。
- `dataSince` 为 `MIN(bucket)` 在 `tz` 下的本地日期；空表为 `null`。
- 每日数组补齐窗口内所有日期；`dataSince` 之前由前端显示「无数据」。

### 6.2 `GET /v1/admin/stats/export`

- 参数与 `/stats` 相同（`table`、`days`、`tz`、`tag`、`file`、`sort`、`order`），忽略 `limit`/`offset`。
- 服务端生成 CSV，UTF-8 BOM，CRLF，`text/csv; charset=utf-8`，`Content-Disposition` 带文件名。
- 超过 **10,000 行** 时返回 400 `export_too_large`，`details.total` 给出匹配总数，提示缩小筛选；不静默截断。
- 列：
  - `files`：`tag,file,downloads,declaredResponseBytes`
  - `requests`：`day,route,tag,file,method,source,status,requests,declaredResponseBytes,handlerMs`
- 以 `'` 前缀转义以 `= + - @` 开头的单元格，防 CSV 公式注入。
- 前端带 Bearer `fetch` → Blob → 触发下载；令牌不出现在 URL。

### 6.3 错误契约

仅管理 JSON API 使用结构化错误，公开 API 保持纯文本：

```json
{ "error": { "code": "invalid_query", "message": "Invalid statistics filter", "details": { "field": "tz" } } }
```

| HTTP | code | 场景 |
| --- | --- | --- |
| 400 | `invalid_query` | 非法 `days`/`tz`/`limit`/`offset`/`sort`/`order`/筛选、重复参数 |
| 400 | `export_too_large` | 导出超过 10,000 行，`details.total` |
| 401 | `unauthorized` | 缺失/错误管理员令牌，保留 `WWW-Authenticate` |
| 503 | `unavailable` | 绑定失败或未处理异常 |
| 405 | `method_not_allowed` | 管理路由不支持的方法（可选） |

- `POST /v1/admin/sync` 保持现有 200/409/502 响应体（同步结果），不包错误信封；脚本依赖该结构。
- `app.onError` 根据路径前缀 `/v1/admin/` 分支返回信封；管理页面与静态资源仍返回纯文本。
- 前端按 `code` 映射中文：`invalid_query` →「请检查筛选条件」、`unauthorized` → 重新登录、`export_too_large` → 显示总数、`unavailable` →「服务暂时不可用」。

### 6.4 校验与查询策略

- `tz`：长度 ≤ 64、字符集 `[A-Za-z0-9_+/-]`，用 `Intl.DateTimeFormat(..., { timeZone })` 试构造；失败返回 400。
- `days`/`limit`/`offset` 为十进制整数；拒绝重复参数（沿用现有 `query.size` 检查）。
- 查询参数只允许出现在 `/v1/admin/stats` 与 `/v1/admin/stats/export`；其他管理路由继续 400。
- `sort`/`order` 只从白名单映射到 SQL 片段，绝不拼接用户原文。

### 6.5 OpenAPI、脚本与文档

- `statsQuery`、响应 schema、错误信封移入 `src/contracts.ts`，路由从 contracts 导入；OpenAPI 自动更新。
- `Get-MirrorStatistics.ps1` 增加 `-Days`、`-TimeZone`、`-Table`、`-Limit`（默认 `30`/`UTC`/`files`/`200`），`-SummaryOnly` 保持。
- README 更新：接口表、`tz` 语义、分页/排序、CSV、15 分钟桶、92 天保留、迁移顺序、构建/测试命令。
- `Invoke-MirrorSync.ps1` 不变。

### 6.6 兼容性

- 默认 `tz=UTC` 时，脚本仍得到 UTC 自然日；`summary` 字段保持，新增字段只增不改。
- `table` 默认 `files`，旧脚本不传 `table` 时行为可预期；`Get-MirrorStatistics.ps1` 会显式传参。
- 管理面板与 Worker 同源部署；部署后已打开的面板标签页需要刷新（旧 JS 不兼容新响应）。README 与发布说明中注明。

## 7. 管理面板前端

### 7.1 技术栈与构建

- **Vite + Preact + TypeScript + TSX**；Chart.js 按需引入；CSS 拆分为普通 CSS 文件。
- 构建产物由 `scripts/build-admin.mjs` 读取并生成 `src/generated/adminAssets.ts`（JSON 字符串，避免模板字面量转义问题）。
- Worker 继续在 `/v1/admin` 返回 HTML、在 `/v1/admin/assets/*` 返回 JS/CSS；不新增 Workers Assets 绑定。
- 严格 CSP 不变：`default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; ...`。
- 生产资源使用 Vite 哈希文件名 + `Cache-Control: public, max-age=31536000, immutable`；HTML `Cache-Control: no-store`。

### 7.2 目录结构

```
src/
  admin/
    index.html
    main.tsx
    app.tsx
    router.ts
    api.ts
    format.ts
    chart.ts
    components/
      Login.tsx
      Shell.tsx
      Notice.tsx
      PeriodPicker.tsx
      Filters.tsx
      Metrics.tsx
      ChartPanel.tsx
      DataTable.tsx
      Pagination.tsx
      ReleasesView.tsx
      SyncView.tsx
    styles/
      base.css
      layout.css
      components.css
    tsconfig.json
  contracts.ts              # zod schema + 导出类型
  generated/
    adminAssets.ts          # 构建生成，gitignore
scripts/
  build-admin.mjs
  prepare-e2e.mjs
vite.config.ts
playwright.config.ts
```

### 7.3 路由与 URL 状态

- hash 路由：`#/traffic?days=30&tag=...&file=...&table=files&page=2&sort=downloads&order=desc&metric=requests`。
- `#/releases?q=...`、`#/sync`。
- `page` 从 1 开始，转换为 `offset=(page-1)*limit`；筛选变更回到第 1 页。
- 刷新、前进/后退、收藏、分享都恢复同一状态；登录前保留待跳转路由。
- `tz` 不写入 URL：始终使用当前浏览器的时区，避免分享链接在别的时区产生误导。

### 7.4 数据层与类型

- `src/contracts.ts` 定义 zod schema：`statsQuery`、`statsResponse`、`statsError`、分页/排序枚举；路由与 OpenAPI 复用。
- 前端只做 `import type { StatsResponse } from '../contracts'`，zod 运行时不进浏览器包。
- `api.ts`：统一 `fetch` 封装，注入 Bearer、`cache: 'no-store'`、`redirect: 'error'`、`AbortController`；解析错误信封为 `ApiError { status, code, details }`；401 清令牌并返回登录。
- 加载/错误/空态由各视图管理；切换视图时 abort 上一个请求。

### 7.5 视图与组件

- **登录**：令牌输入、错误提示、`/v1/admin/status` 校验；令牌存 `sessionStorage`。
- **统计**：
  - 指标卡：请求量、完整下载、响应流量、错误请求、平均处理耗时（5 项，响应式网格）。
  - 图表：每日趋势，指标切换（请求/完整下载/流量/错误），前后一天选择与 `aria-live` 输出。
  - 筛选：文件名子串、版本标签 datalist；提交/清除。
  - 表格：文件统计/请求明细两个 tab；服务端分页、总数、排序；请求明细显示 HTTP 状态与耗时合计。
  - CSV 导出按钮：当前 tab + 当前筛选/排序/时区。
- **版本目录**：保留现有搜索、展开、复制校验值/链接；时间按浏览器时区显示。
- **同步记录**：保留最近一轮指标、历史展开、手动同步与轮询；时间按浏览器时区显示。

### 7.6 Chart.js

- 单数据集柱状图，`type: 'bar'`；`labels` 为本地日期（`MM-DD`），`data` 为当前指标。
- 按需注册 `BarController`、`BarElement`、`CategoryScale`、`LinearScale`、`Tooltip`；不引入图例/动画（90 根柱时关闭动画）。
- Y 轴与 tooltip 按指标格式化：计数用 `Intl.NumberFormat`，字节用 `formatBytes`。
- 保留现有前后一天控件与 `aria-live` 输出；canvas 设 `role="img"` 与 `aria-label`。
- 同步渲染一个 `.sr-only` 数据表（日期 + 指标值），作为 canvas 的可访问性替代。
- 90 天柱状仍可读；未来需要版本对比/多序列时再评估 uPlot。

### 7.7 CSV 导出

- 点击导出：`fetch('/v1/admin/stats/export?...', { headers: { Authorization } })`。
- 成功：`response.blob()` → `URL.createObjectURL` → 临时 `<a download>`；随后释放 URL。
- 失败：解析 JSON 错误信封；`export_too_large` 显示匹配总数与缩小筛选建议；401 回登录。
- 令牌只在 Authorization 头，不拼进 URL。

### 7.8 时区展示

- `const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'`，随 `/stats` 与导出发送。
- 同步/发布等瞬间时间用 `Intl.DateTimeFormat('zh-CN', { timeZone: tz, dateStyle, timeStyle })`。
- 统计 API 返回的 `day` 已经是 `tz` 下的日期字符串，**不要**再 `new Date(day)` 后按浏览器时区格式化，否则会偏移一天；直接显示或按 `YYYY-MM-DD` 解析。
- 页面头部/脚注显示「时区：Asia/Shanghai」；`dataSince` 之前的日期显示「无数据」而不是 0，图表用空心柱或留白区分。

### 7.9 可访问性

- 保留跳过链接、焦点管理、`aria-live` 通知、表格 `caption`/`scope`/`aria-sort`。
- 图表 canvas + 隐藏数据表 + 键盘前后一天；tooltip 不作为唯一信息来源。
- 尊重 `prefers-reduced-motion`；图表关闭动画。
- E2E 中用 `@axe-core/playwright` 对登录、统计、版本、同步做冒烟，禁止 serious/critical。

### 7.10 CSS、缓存与 CSP

- 现有 15KB 手写 CSS 拆为 `base.css`（变量/reset）、`layout.css`（侧栏/主区）、`components.css`（面板/表格/图表/分页）；保持现有浅色视觉。
- Vite 将 CSS 打包为单个哈希文件；HTML 引用带哈希的 JS/CSS。
- 生成模块包含 `{ path, type, body }` 列表；Worker 用 Map 提供，哈希资源设 immutable，HTML no-store。
- 图标继续使用 `lucide-static` 字符串，通过受控 `Icon` 组件注入 SVG；不引入 `lucide-preact`。
- 不引入 Tailwind/UI 框架；用 CSS 变量约束颜色与间距。

## 8. 构建、测试与工具链

### 8.1 npm 脚本

| 脚本 | 作用 |
| --- | --- |
| `build:ui` | `vite build` + 生成 `src/generated/adminAssets.ts` |
| `dev:api` | `wrangler dev`（8787） |
| `dev:ui` | Vite dev server（5173，`/v1` 代理到 8787） |
| `dev` | 并行运行 `dev:api` + `dev:ui`（`concurrently`） |
| `predev` / `pretest` / `pretypecheck` / `predeploy` | 自动执行 `build:ui` |
| `test` | 原有 workerd 集成测试 |
| `test:unit` | Vitest + happy-dom（格式化、路由、时区日界纯函数） |
| `test:e2e` | Playwright（本地 Worker + 种子数据） |
| `test:all` | `test` + `test:unit` + `test:e2e` |
| `typecheck` | 根 tsconfig + test tsconfig + admin tsconfig |

生成物 `src/generated/adminAssets.ts` 不入库；首次 clone 或切换分支后由 `pre*` 钩子生成。若 IDE 提示缺失，先跑 `npm run build:ui`。

### 8.2 tsconfig

- 根 `tsconfig.json`：继续面向 Worker，`lib: ["es2024"]`；排除 `src/admin`，包含 `src/generated`。
- `src/admin/tsconfig.json`：`lib: ["ES2024", "DOM", "DOM.Iterable"]`、`jsx: "react-jsx"`、`jsxImportSource: "preact"`、`types: ["vite/client"]`；包含 `src/admin/**/*` 与 `src/contracts.ts`。
- `test/tsconfig.json`：继续覆盖 workerd 测试与 `src/generated`。
- `typecheck` 三段都跑，避免 Worker 与浏览器 DOM 类型互相污染。

### 8.3 测试分层

**workerd 集成测试（现有 + 新增）**

- 15 分钟桶 UPSERT、日聚合、时区窗口、DST、`+5:45` 时区。
- 分页/排序/总数/筛选；`table=files|requests`；`limit`/`offset` 边界。
- `tz` 默认 UTC、非法 `tz` 400、重复参数 400。
- CSV 导出：BOM、表头、行数、`export_too_large`、401、令牌不出现在 URL。
- 错误信封：`invalid_query`、`unauthorized`、`unavailable`；同步 409/502 响应体不变。
- 保留清理：92 天前删除、边界保留、归档表不受影响。
- 现有 44 个测试保持通过；公开 API 快照/行为不变。

**Vitest 单测（happy-dom）**

- `localMidnightUtc` / `localDayRange`：`Asia/Shanghai`、`America/New_York`（春季/秋季 DST）、`Asia/Kathmandu`（+5:45）、`Australia/Lord_Howe`（30 分钟 DST）。
- `formatBytes`、数字/时间格式化、hash 路由解析与序列化、CSV 公式转义、错误码映射。

**Playwright E2E**

- 登录成功/失败/退出；刷新后会话保持。
- 统计：指标卡、图表、指标切换、7/30/90、自定义天数、筛选、tab 切换、分页、排序、CSV 下载。
- 时区矩阵：`Asia/Shanghai`、`America/New_York`、`Asia/Kathmandu` 下的日标签与合计；断言边界请求落在正确的本地日。
- 版本目录搜索/复制；同步历史/手动同步按钮状态（同步本身由 workerd 测试覆盖，E2E 不访问 GitHub）。
- axe 冒烟（登录、统计、版本、同步）。

**E2E 种子**

- `scripts/prepare-e2e.mjs`：使用独立的 `.wrangler/e2e` 持久化目录；应用本地 D1 迁移；插入相对当前时间的 15 分钟桶（含本地午夜边界、429、HEAD、206、错误状态）；写入 R2 的 catalog 与 sync 状态。
- Playwright `webServer` 启动 `wrangler dev --persist-to .wrangler/e2e`；`.dev.vars` 提供 `ADMIN_TOKEN` 测试值（文档说明，不提交）。
- 同步视图的种子数据固定，避免 E2E 依赖 GitHub 网络。

### 8.4 暂不纳入

- GitHub Actions / CI（E2E 稳定后单独加）。
- 视觉回归截图。
- 组件快照测试。

## 9. 迁移与发布

### 9.1 阶段

| 阶段 | 内容 | 产出 |
| --- | --- | --- |
| 0 | 收尾当前 WIP 并提交；补 429 过滤测试 | 干净基线 |
| 1 | contracts、0002 迁移、15 分钟桶写入/读取、时区日界、分页/排序、CSV、错误信封、OpenAPI/脚本/README | 后端可独立验证 |
| 2 | Vite/Preact 脚手架、生成资产、登录/路由/API 客户端、三视图迁移、Chart.js、CSV、a11y | 新面板 |
| 3 | Playwright/Vitest 全套、axe、清理旧字符串模块、文档收尾 | 可发布 |
| 4（后续） | CI、会话鉴权、成本量化、长期保留/降采样 | 独立分支 |

阶段 1 与 2 的 PR 可以分开评审，但**发布必须同一版本**：面板与 Worker 同源，旧面板不兼容新 `/stats` 响应。已打开的管理页刷新即可。

### 9.2 发布顺序

1. 本地：`npm ci`、`npm run typecheck`、`npm test`、`npm run test:unit`、`npm run test:e2e`。
2. 应用 `0002_traffic_bucket.sql` 与 `0003_archive_traffic_daily.sql`（remote）。`0003` 只复制旧表，旧 Worker 仍可运行。
3. `npm run deploy`（构建面板 + 部署 Worker）。
4. 冒烟：登录、统计、时区、分页、CSV、版本、同步。
5. 观察日志：`statistics_write_failed`、`statistics_cleanup_failed`、5xx。
6. 可选：再执行一次 `0003` 中的 `INSERT OR IGNORE ... SELECT` 补抓部署窗口内的旧数据；确认稳定后可 `DROP TABLE traffic_daily`。

### 9.3 回滚

- 直接重新部署上一版本 Worker；`traffic_daily` 未被重命名或删除，旧代码继续写入。`traffic_bucket` 中的新数据保留但不被读取，后续可重新部署新版本继续。
- 若已在验证后手动 `DROP TABLE traffic_daily`，回滚需要先按 `0001_init.sql` 重建该表结构；常规回滚窗口内不要提前删除。
- 回滚窗口内 `traffic_daily` 可能缺少新版本期间的数据；这是可接受的回滚代价，不回填。

### 9.4 验收清单

- [ ] 公开 `/v1/releases`、`/v1/downloads/...` 行为、URL、鉴权、限流不变；现有测试通过。
- [ ] 管理页无内联 script/style，CSP 不变；登录/退出/刷新会话正常。
- [ ] 统计按浏览器时区展示；`Asia/Shanghai`、`America/New_York`、`Asia/Kathmandu` 的边界用例正确。
- [ ] 分页可到达全部行；总数、排序、筛选一致；非法参数返回结构化 400。
- [ ] CSV 导出当前筛选全量、BOM、表头/转义/上限/401 处理正确；令牌不出现在 URL。
- [ ] 15 分钟桶每请求一次 UPSERT；92 天清理生效；归档表保留旧数据。
- [ ] 图表指标切换、平均耗时、前后一天/键盘/隐藏数据表可用；axe 无 serious/critical。
- [ ] `typecheck`、workerd 测试、单测、E2E 全绿；构建后 JS gzip 体积在预算内（建议 ≤ 150KB）。

## 10. 风险与缓解

| 风险 | 缓解 |
| --- | --- |
| 时区/DST 计算错误 | 纯函数测试 + 多时区 E2E；15 分钟桶对齐所有现行偏移；边界断言 |
| 15 分钟桶行数增长 | 92 天保留；两周后只读容量检查；超阈值再评估小时桶/降采样 |
| 迁移顺序导致写入失败 | 先加表；归档用幂等复制而非改名，旧 Worker 在部署窗口内仍可运行 |
| 新面板回归 | 迁移前梳理现有行为清单；E2E 覆盖登录/统计/版本/同步；保留旧模块直到验收 |
| Chart.js 可访问性 | canvas `role="img"` + 隐藏数据表 + 键盘前后一天 + axe |
| D1 绑定参数限制 | 服务端生成的日期/epoch 内联；用户输入全部绑定；90 行 CTE 可控 |
| CSV 公式注入 | `= + - @` 前缀单引号转义；文件名/标签本身已受限 |
| 已打开旧面板标签页 | 发布说明提示刷新；HTML no-store；资源哈希化 |
| 统计写失败不可见 | 保留 `statistics_write_failed` 日志；后续在状态页/告警中暴露（Parked） |

## 11. 后续可选工作（Parked）

1. **成本量化**：生产 D1 行数、库体积、写入/查询延迟；决定是否采样、换 Analytics Engine 或降采样。
2. **CI**：GitHub Actions 跑 build/typecheck/workerd/unit/E2E。
3. **鉴权硬化**：短期 HttpOnly cookie 会话 + CSRF、管理操作审计。
4. **长期保留**：92 天以上日桶降采样，支持年度趋势。
5. **更多展示**：版本对比、Top 文件榜、自动刷新、告警。
6. **同步状态存储**：R2 单对象历史 → D1，便于查询与分页（当前量级无需）。

## 附录 A：关键文件变更

| 文件 | 变更 |
| --- | --- |
| `src/statistics.ts` | 15 分钟桶写入、时区日界、CTE 查询、分页/排序、清理 |
| `src/contracts.ts` | 新增：stats/error zod schema 与类型 |
| `src/routes/admin.ts` | 新查询参数、导出端点、结构化错误、OpenAPI |
| `src/middleware.ts` | 查询策略放行 `/stats/export`；管理错误信封 |
| `src/http.ts` | `adminError` 辅助；公开错误不变 |
| `src/app.ts` | 导出路由、静态资源、405 列表 |
| `src/generated/adminAssets.ts` | 构建生成（gitignore） |
| `src/admin/**` | 新增：Preact 面板、路由、API、组件、CSS |
| `src/adminPage.ts`、`src/adminStyle.ts`、`src/adminClient.ts` | 迁移完成后删除 |
| `migrations/0002_traffic_bucket.sql` | 新建 15 分钟桶 |
| `migrations/0003_archive_traffic_daily.sql` | 旧表幂等复制归档 |
| `scripts/build-admin.mjs` | Vite 构建 + 生成资产模块 |
| `scripts/prepare-e2e.mjs` | E2E 本地 D1/R2 种子 |
| `scripts/Get-MirrorStatistics.ps1` | 新参数 |
| `README.md` | 接口、时区、迁移、构建/测试文档 |
| `test/index.spec.ts` / `test/e2e/**` | 新增覆盖 |

## 附录 B：API 响应字段说明

| 字段 | 说明 |
| --- | --- |
| `timeZone` | 规范化后的 IANA 时区；默认 `UTC` |
| `period.from` / `through` | `tz` 下的本地日期字符串 |
| `dataSince` | 新桶中最早数据在 `tz` 下的日期；空表为 `null` |
| `summary.averageHandlerMs` | `round(sum(handler_ms)/sum(requests))` |
| `daily[].day` | 本地日期；直接展示，不要二次时区转换 |
| `rows.total` | 当前筛选/表的总行数 |
| `rows.items` | `files` 或 `requests` 结构的联合，由 `table` 区分 |
| `filters.tag` / `filters.file` | 回显生效的筛选；未设置为 `null` |
