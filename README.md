# Cafe.Launcher.Downloads

Cafe Launcher 的 Cloudflare Worker 下载镜像与 OpenAPI 服务，部署名 `cafe-launcher-downloads`，生产域名 `https://download.cafe-launcher.saibamidori.com`。

Worker 从 GitHub Releases 同步最近若干版本的资产到 R2，只在 `SHA256SUMS` 校验通过后对外提供不可变下载，并用 D1 以 15 分钟桶记录请求统计，按访问者本地时区聚合为自然日。Swagger UI 位于 `/docs`，ReDoc 位于 `/redocs`，OpenAPI 3.1 描述位于 `/openapi.json` 和 `/openapi.yaml`。

> 独立的 `Cafe.Launcher.OpenAPI` 仓库已删除。OpenAPI 迁移在本仓库就地完成，Worker 名称与自定义域名保持不变。

## 接口

| 接口 | 方法 | 用途 |
| --- | --- | --- |
| `/v1/health` | GET / HEAD | 进程健康检查，不表示版本已同步 |
| `/v1/releases` | GET / HEAD | 仅列出完成校验的镜像版本，下载 URL 为 `/v1/downloads/...` 相对路径 |
| `/v1/downloads/<tag>/<asset-name>` | GET / HEAD | 下载就绪文件，支持单段 Range、ETag、If-Range 与条件请求 |
| `/v1/admin` | GET / HEAD | 管理面板页面，只含界面不含凭据 |
| `/v1/admin/status` | GET / HEAD | 查看最后一次同步状态，需要管理员 Bearer 令牌 |
| `/v1/admin/stats` | GET / HEAD | 按本地时区查询每日趋势、完整下载、分页的文件统计或请求明细，需要管理员 Bearer 令牌 |
| `/v1/admin/stats/export` | GET / HEAD | 按当前筛选导出 CSV（最多 10,000 行），需要管理员 Bearer 令牌 |
| `/v1/admin/releases` | GET / HEAD | 查看镜像版本、文件大小、SHA-256 和下载路径，需要管理员 Bearer 令牌 |
| `/v1/admin/sync/history` | GET / HEAD | 查看同步锁状态与最近 20 轮同步记录，需要管理员 Bearer 令牌 |
| `/v1/admin/sync` | POST | 等待一轮有界同步完成，需要管理员 Bearer 令牌 |

`/v1` 是当前唯一版本前缀，去掉前缀的路径继续作为兼容别名。根 `/` 与 `/v1` 均返回 404。查询参数仅在统计与导出接口开放。配置 `DOWNLOAD_TOKEN` 后，公开下载与版本接口需要下载令牌，管理接口使用独立的 `ADMIN_TOKEN`。

### 管理面板

在 `/v1/admin` 输入 `ADMIN_TOKEN` 后，默认进入总览：汇总镜像健康、今日请求 / 下载 / 流量 / 错误率、14 天趋势、最近同步、最新版本与 Top 5 文件。流量页支持按日期窗口、版本或文件名查询，每日趋势与指标切换、服务端分页与排序、CSV 导出；版本页可搜索、展开并复制下载链接与校验值；同步页可查看最近 20 轮批次并发起一轮同步。统计按浏览器时区展示，并排除管理面板自身的页面与 API 流量。令牌存储在当前标签页的 `sessionStorage` 中，退出管理会清除令牌。复制的下载链接仍遵循服务的下载鉴权配置。设计说明见 [`docs/admin-redesign.md`](./docs/admin-redesign.md)。

`GET /v1/admin/stats` 支持以下可选参数：

- `days` 为 1 到 90 的十进制整数，默认 30，包含今天，按 `tz` 的本地自然日计算。
- `tz` 为 IANA 时区，默认 `UTC`；面板始终发送浏览器时区。
- `tag` 精确匹配带 `v` 前缀的版本标签。
- `file` 不区分大小写地匹配文件名的一部分，支持最多 200 个 ASCII 字符。
- `table` 为 `files`（默认）或 `requests`；响应只包含所选表的分页结果。
- `limit` 为 1 到 200（默认 20），`offset` 从 0 开始。
- `sort` 与 `order` 受白名单约束；文件表支持下载量/流量/标签/文件名，请求表支持日期/请求量/流量/耗时/状态/标签/文件名/路由/方法/来源。

`GET /v1/admin/stats/export` 使用相同筛选与排序，导出当前表的全部匹配行；超过 10,000 行返回 `export_too_large`。CSV 使用 UTF-8 BOM 与 CRLF，便于 Excel 打开。

筛选作用于全部统计结果。每日序列补齐零请求日期；响应提供 `dataSince`，切换统计口径前的日期由面板显示为「无数据」。完整下载按文件 `GET 200` 响应计数。总响应流量按 `GET 200/206` 的声明字节计算，实际传输量可能不同。管理 API 错误使用 `{ "error": { "code", "message" } }`；`POST /v1/admin/sync` 仍返回同步结果本体。

同步历史保留最近 20 轮，区分定时和手动触发。上线前已有的最后一次同步会保留为来源未知的记录。同步锁有冲突时返回 409，发生批次错误时返回 502，响应保留同步结果和错误详情。

## 行为契约

- R2 私有桶 `cafe-launcher-releases`（绑定 `RELEASES`）保存镜像资产、版本目录与同步状态；D1 统计库 `cafe-launcher-downloads-stats`（绑定 `STATS`）保存 15 分钟聚合计数，旧的 UTC 日桶保留在 `traffic_daily_utc_archive`。
- 统计写入仍是每个请求一次原子 UPSERT；15 分钟桶保证任意现行 IANA 时区的本地午夜不会落在桶内。细粒度数据保留 92 天，由 scheduled handler 每日清理一次。
- Cron 每 10 分钟同步一次：读取源仓库最近 `SYNC_RELEASE_COUNT` 个 release（默认 3），每轮最多复制 `SYNC_ASSET_LIMIT` 个资产（默认 2），单轮有时间上限。
- 资产先对照 release 的 `SHA256SUMS` 校验，清单与资产集合不一致时整版跳过；已发布的 tag 保持不可变，资产变化或大小不符需要人工处理。
- 下载路由按 IP 做近似限流（约每分钟 120 次），多段 Range 不支持；可选的 `DOWNLOAD_TOKEN` 让所有公开路由强制 Bearer 鉴权，管理接口始终使用独立的 `ADMIN_TOKEN`。
- 请求日志与统计不记录 IP、凭据、查询字符串或用户标识；管理面板页面与 API 流量不写入统计桶，统计查询也排除 `admin` / `admin_page` 路由。GitHub 元数据接口失败或被限流时，同步回退到 `https://api.cafe-launcher.saibamidori.com/api/v2/launcher/releases`；资产地址与校验值仍按固定仓库校验。

## 项目结构

- `src/index.ts` 导出 Worker 的 HTTP 和 Cron 入口，两条同步入口共用 `src/sync.ts` 中的批次逻辑；Cron 同时触发统计保留清理。
- `src/time.ts` 负责 IANA 时区的本地日界与 DST；`src/contracts.ts` 是管理 API 的 zod 单一事实源。
- `src/admin/` 是 Vite + React + Tailwind + TanStack Query + Recharts 管理面板；`src/generated/adminAssets.ts` 由 `npm run build:ui` 生成且不入库。
- `vite.config.mts` 与 `scripts/build-admin.mjs` 负责面板构建、哈希资源与内嵌；`package.json` 的 `predev` / `pretest` / `pretypecheck` / `predeploy` 自动重建。
- `src/app.ts` 统一注册规范路由、兼容别名、请求策略和错误处理。`src/middleware.ts` 负责鉴权、限流和请求统计。[Hono 中间件指南](https://hono.dev/docs/guides/middleware) · [Cloudflare Scheduled Handler 示例](https://developers.cloudflare.com/workers/runtime-apis/handlers/scheduled/)
- `src/routes/` 按接口维护 Chanfana 路由与 OpenAPI 定义，文档中分别声明公开接口和管理接口的 Bearer 鉴权。[Chanfana Hono 示例](https://github.com/cloudflare/chanfana/blob/main/docs/getting-started.md)

## 本地开发

```powershell
npm ci
npm run cf-typegen
npm run typecheck
npm test
npm run test:e2e
npx wrangler deploy --dry-run
npx wrangler d1 migrations apply cafe-launcher-downloads-stats --local
npm run dev
```

复制 `.dev.vars.example` 为 `.dev.vars` 配置本地令牌。`npm run dev` 会先构建面板，再并行启动 `wrangler dev`（8787）与 Vite（5173）；开发界面访问 `http://localhost:5173`，API 通过 Vite 代理到 Worker。生产页面由 Worker 在 `/v1/admin` 直接提供。测试在 workerd 中运行，R2 与缓存使用本地隔离存储；`npm test` 会通过 `pretest` 重建面板资源。`npm run test:e2e` 使用 Playwright + axe，通过本机 Edge 在 8788 启动本地 Worker，覆盖登录成功/失败、四页、axe、375 移动抽屉以及 1024/768 无横向溢出检查；可用 `PLAYWRIGHT_CHANNEL=chrome` 切换浏览器。

## 部署

`ADMIN_TOKEN`、`DOWNLOAD_TOKEN` 与可选的 `GITHUB_TOKEN` 使用 `wrangler secret put` 配置，不写入仓库。部署到 Cloudflare 后，管理脚本 `scripts/Invoke-MirrorSync.ps1` 与 `scripts/Get-MirrorStatistics.ps1` 默认访问 `https://download.cafe-launcher.saibamidori.com`，并从 `.secrets/admin-token` 读取本地令牌副本（已忽略，不要提交）。`Get-MirrorStatistics.ps1` 支持 `-Days`、`-TimeZone`、`-Table`、`-Limit` 与 `-SummaryOnly`。

`wrangler.jsonc` 中的 custom domain、R2、D1、限流与 Cron 绑定随部署保持绑定。`npm run deploy` 会通过 `predeploy` 自动执行 `build:ui`，生成的面板资源随 Worker 一起发布。

生产数据库可以一次应用待处理迁移再部署：`0003` 会**复制**旧 UTC 日桶到 `traffic_daily_utc_archive`，不会重命名或删除 `traffic_daily`，因此部署窗口内旧 Worker 仍可正常读写，回滚也只需重新部署上一版本。新 Worker 不再使用 `traffic_daily`；验证稳定后可手动执行 `DROP TABLE traffic_daily` 清理。

```powershell
npx wrangler d1 migrations apply cafe-launcher-downloads-stats --remote
```

应用迁移 → 部署新 Worker → 冒烟统计/CSV/时区/同步；如需保留切换窗口内的最后一批旧数据，可在部署后再执行一次 `0003` 中的 `INSERT OR IGNORE ... SELECT`。

[Cloudflare D1 迁移文档](https://developers.cloudflare.com/d1/reference/migrations/)

## 源代码

本服务源代码已公开，并采用 [MIT License](./LICENSE)。桌面启动器源码位于 [bluearchive-cafe/Cafe.Launcher.Avalonia](https://github.com/bluearchive-cafe/Cafe.Launcher.Avalonia)。
