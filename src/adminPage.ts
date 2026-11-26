import {
  BookOpen, ChartNoAxesColumnIncreasing, ChevronLeft, ChevronRight, Download,
  Folder, History, LogOut, RefreshCw,
} from 'lucide-static';

function icon(markup: string, className = '') {
  return `<span class="icon ${className}" aria-hidden="true">${markup}</span>`;
}

export const ADMIN_PAGE = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="robots" content="noindex, nofollow">
  <title>Cafe Launcher 下载镜像 · 管理面板</title>
  <link rel="stylesheet" href="/v1/admin/assets/console.css">
  <script defer src="/v1/admin/assets/console.js"></script>
</head>
<body>
  <template id="disclosure-icon">${icon(ChevronRight, 'disclosure-icon')}</template>
  <a class="skip" href="#main">跳转到内容</a>
  <div class="layout">
    <aside class="sidebar">
      <div class="brand"><span class="brand-mark">${icon(Download, 'brand-icon')}</span><div><strong>Cafe Launcher</strong><span>下载镜像</span></div></div>
      <nav id="navigation" aria-label="管理面板" hidden>
        <button type="button" data-view="traffic" aria-current="page">${icon(ChartNoAxesColumnIncreasing, 'nav-icon')}下载统计</button>
        <button type="button" data-view="releases">${icon(Folder, 'nav-icon')}版本目录</button>
        <button type="button" data-view="sync">${icon(History, 'nav-icon')}同步记录</button>
      </nav>
      <div class="sidebar-footer">
        <a href="/docs" target="_blank" rel="noopener">${icon(BookOpen, 'nav-icon')}API 文档</a>
        <button type="button" id="logout" hidden>${icon(LogOut, 'nav-icon')}退出管理</button>
      </div>
    </aside>
    <main id="main" tabindex="-1">
      <section id="login" class="login">
        <form id="login-form" class="panel login-panel">
          <h1>管理面板</h1>
          <p class="muted">输入管理员令牌以查看下载统计和管理版本同步。</p>
          <label for="token">管理员令牌</label>
          <input id="token" type="password" required autocomplete="off" spellcheck="false" placeholder="ADMIN_TOKEN">
          <p id="login-error" class="notice error" role="alert" hidden></p>
          <button id="login-button" class="primary" type="submit">连接</button>
        </form>
      </section>
      <div id="workspace" hidden>
        <header class="page-header">
          <div><h1 id="view-title">下载统计</h1><p id="view-description" class="muted"></p></div>
          <div class="actions">
            <div id="period" class="segments" role="group" aria-label="统计周期">
              <button type="button" data-days="7" aria-pressed="false">7 天</button>
              <button type="button" data-days="30" aria-pressed="true">30 天</button>
              <button type="button" data-days="90" aria-pressed="false">90 天</button>
            </div>
            <button type="button" id="refresh" class="primary icon-label">${icon(RefreshCw)}更新数据</button>
            <button type="button" id="start-sync" class="primary" hidden>立即同步</button>
          </div>
        </header>
        <p id="notice" class="notice" role="status" hidden></p>
        <section id="traffic" aria-labelledby="view-title">
          <dl class="panel metrics">
            <div><dt>请求量</dt><dd id="requests">—</dd></div>
            <div><dt>完整下载</dt><dd id="downloads">—</dd></div>
            <div><dt>响应流量</dt><dd id="bytes">—</dd></div>
            <div><dt>错误请求</dt><dd id="errors">—</dd></div>
          </dl>
          <div class="panel chart-panel">
            <div class="chart-header">
              <h2 id="chart-title">每日请求</h2>
              <div id="chart-controls" class="chart-controls" role="group" aria-label="查看每日请求量" hidden>
                <button id="chart-previous" type="button" aria-label="前一天">${icon(ChevronLeft)}</button>
                <output id="chart-value"></output>
                <button id="chart-next" type="button" aria-label="后一天">${icon(ChevronRight)}</button>
              </div>
            </div>
            <div id="chart" class="chart" role="group" aria-labelledby="chart-title" hidden>
              <div id="chart-axis" class="chart-axis" aria-hidden="true"></div>
              <div class="chart-main">
                <div id="chart-bars" class="chart-bars" role="group" aria-label="按日期浏览柱形，使用左右方向键切换"></div>
                <div id="chart-dates" class="chart-dates" aria-hidden="true"></div>
              </div>
            </div>
            <p id="chart-empty" class="empty">等待统计数据。</p>
          </div>
          <div class="panel data-panel">
            <div id="traffic-tabs" class="tabs" role="group" aria-label="统计表格">
              <button type="button" data-table="files" aria-pressed="true">文件统计</button>
              <button type="button" data-table="requests" aria-pressed="false">请求明细</button>
            </div>
            <form id="filters" class="filters">
              <label>文件名 <input id="file-filter" placeholder="文件名关键词" maxlength="200"></label>
              <label>发布版本 <input id="tag-filter" list="tag-options" placeholder="全部版本" maxlength="100"><datalist id="tag-options"></datalist></label>
              <button type="submit">查询</button>
              <button id="reset-filters" type="button" hidden>清除筛选</button>
            </form>
            <p id="traffic-scroll-hint" class="muted scroll-hint" hidden>横向滚动可查看其余列</p>
            <div id="traffic-scroll" class="table-scroll" role="region" aria-label="流量统计表">
              <table id="traffic-table" hidden><thead id="traffic-head"></thead><tbody id="traffic-rows"></tbody></table>
              <p id="traffic-empty" class="empty">等待统计数据。</p>
            </div>
            <div class="table-footer">
              <p id="traffic-note" class="muted"></p>
              <div class="pagination" aria-label="统计分页" hidden>
                <button type="button" id="previous" class="icon-label">${icon(ChevronLeft)}上一页</button>
                <span id="page-number" aria-live="polite"></span>
                <button type="button" id="next" class="icon-label">下一页${icon(ChevronRight)}</button>
              </div>
            </div>
            <p id="metric-note" class="muted footnote"></p>
          </div>
        </section>
        <section id="releases" aria-labelledby="view-title" hidden>
          <div class="panel data-panel">
            <div class="filters catalog-filter"><label>搜索版本或文件 <input id="release-search" type="search" placeholder="版本号或文件名"></label><p id="release-count" class="muted"></p></div>
            <div id="release-list"><p class="empty">等待读取版本目录。</p></div>
          </div>
        </section>
        <section id="sync" aria-labelledby="view-title" hidden>
          <div class="panel sync-overview">
            <div class="sync-heading"><div><h2>最近一轮</h2><p id="latest-time" class="muted"></p></div><span id="sync-state" class="state"></span></div>
            <dl class="metrics">
              <div><dt>上传文件</dt><dd id="sync-uploaded">—</dd></div>
              <div><dt>上传体积</dt><dd id="sync-bytes">—</dd></div>
              <div><dt>就绪版本</dt><dd id="sync-ready">—</dd></div>
              <div><dt>待处理版本</dt><dd id="sync-pending">—</dd></div>
            </dl>
          </div>
          <div class="panel data-panel">
            <div class="section-header"><h2>同步历史</h2><p id="history-note" class="muted"></p></div>
            <div id="history"><p class="empty">等待读取同步记录。</p></div>
          </div>
        </section>
      </div>
    </main>
  </div>
</body>
</html>`;
