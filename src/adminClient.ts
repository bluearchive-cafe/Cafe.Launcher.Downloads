export const ADMIN_CLIENT = String.raw`(() => {
  'use strict';

  const prefix = '/v1/admin';
  const tokenKey = 'cafe-mirror-admin-token';
  const pageSize = 10;
  const byId = id => document.getElementById(id);
  const viewInfo = {
    traffic: ['下载统计', '按 UTC 自然日汇总下载镜像的请求、流量与错误。'],
    releases: ['版本目录', '查看已校验的镜像文件、大小、SHA-256 与下载链接。'],
    sync: ['同步记录', '查看镜像同步批次、待处理版本和错误详情。'],
  };
  const triggerLabels = { manual: '手动触发', scheduled: '定时触发', unknown: '来源未知' };
  const numberFormat = new Intl.NumberFormat('zh-CN');
  const compactNumber = new Intl.NumberFormat('zh-CN', { notation: 'compact' });
  const byteFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const fileColumns = [
    ['文件名', 'traffic-file'], ['发布版本', 'traffic-version'],
    ['完整下载', 'num traffic-count'], ['完整下载流量', 'num traffic-bytes'],
  ];
  const requestColumns = [
    ['日期（UTC）', 'traffic-date'], ['文件名', 'traffic-file'], ['HTTP', 'traffic-status'],
    ['请求量', 'num traffic-count'], ['响应流量', 'num traffic-bytes'], ['处理耗时合计', 'num traffic-duration'],
    ['路由', 'traffic-route'], ['版本', 'traffic-version'], ['方法', 'traffic-method'], ['来源', 'traffic-source'],
  ];

  let token = readToken();
  let session = 0;
  let view = 'traffic';
  let days = 30;
  let filters = {};
  let table = 'files';
  let page = 0;
  let statistics = null;
  let releases = [];
  let knownTags = new Set();
  let historyActive = false;
  let syncing = false;
  let load = null;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function readToken() {
    try { return sessionStorage.getItem(tokenKey) || ''; }
    catch { return ''; }
  }

  function saveToken(value) {
    try {
      if (value) sessionStorage.setItem(tokenKey, value);
      else sessionStorage.removeItem(tokenKey);
    } catch {
      // Credentials remain usable for the current page when storage is disabled.
    }
  }

  function formatBytes(value) {
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
    const unit = value > 0 ? Math.min(units.length - 1, Math.floor(Math.log2(value) / 10)) : 0;
    return byteFormat.format(value / 1024 ** unit) + ' ' + units[unit];
  }

  function renderVolume(id, value) {
    const target = byId(id);
    if (value === undefined) {
      target.textContent = '—';
      return;
    }
    const [amount, unit] = formatBytes(value).split(' ');
    target.replaceChildren(amount, element('span', ' ' + unit, 'metric-unit'));
  }

  function formatTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toISOString().slice(0, 19).replace('T', ' ');
  }

  function notice(text = '', tone = '', id = 'notice') {
    const node = byId(id);
    node.textContent = text;
    node.className = 'notice ' + tone;
    node.hidden = !text;
  }

  async function api(path, credential, { method = 'GET', signal, syncResponse = false } = {}) {
    const response = await fetch(prefix + path, {
      method, signal, cache: 'no-store', redirect: 'error',
      headers: { Authorization: 'Bearer ' + credential },
    });
    if (response.ok || (syncResponse && [409, 502].includes(response.status))) return response.json();
    const error = new Error(response.status === 400 ? '请检查版本标签和文件名筛选条件。' : '请求失败（HTTP ' + response.status + '）。');
    error.status = response.status;
    throw error;
  }

  function showConnected(connected) {
    byId('login').hidden = connected;
    byId('navigation').hidden = !connected;
    byId('logout').hidden = !connected;
    byId('workspace').hidden = !connected;
  }

  function resetSession(message = '') {
    session++;
    load?.abort();
    load = null;
    token = '';
    saveToken('');
    syncing = false;
    historyActive = false;
    days = 30;
    filters = {};
    table = 'files';
    page = 0;
    knownTags = new Set();
    byId('login-form').reset();
    byId('filters').reset();
    byId('release-search').value = '';
    byId('tag-options').replaceChildren();
    byId('reset-filters').hidden = true;
    byId('workspace').removeAttribute('aria-busy');
    byId('refresh').disabled = false;
    renderTraffic(null);
    renderCatalog(null);
    renderHistory(null);
    setView('traffic');
    showConnected(false);
    notice('', '', 'notice');
    notice(message, 'error', 'login-error');
    byId('token').focus();
  }

  function reportError(error) {
    if (error.status === 401) resetSession('管理员令牌无效，请重新连接。');
    else notice(error.message || '无法连接管理接口。', 'error');
  }

  function setView(next) {
    view = next;
    byId('view-title').textContent = viewInfo[view][0];
    byId('view-description').textContent = viewInfo[view][1];
    for (const button of byId('navigation').querySelectorAll('button')) {
      if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    for (const name of Object.keys(viewInfo)) byId(name).hidden = name !== view;
    byId('period').hidden = view !== 'traffic';
    byId('start-sync').hidden = view !== 'sync';
    byId('refresh').classList.toggle('primary', view !== 'sync');
    renderPeriod();
  }

  function renderPeriod() {
    for (const button of byId('period').querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.days) === days));
    }
  }

  async function refresh({ quiet = false } = {}) {
    if (!token) return;
    load?.abort();
    const request = new AbortController();
    const selected = view;
    load = request;
    if (!quiet) notice('正在读取数据…');
    byId('refresh').disabled = true;
    byId('workspace').setAttribute('aria-busy', 'true');
    try {
      if (selected === 'traffic') {
        const query = new URLSearchParams({ days: String(days), ...filters });
        const data = await api('/stats?' + query, token, { signal: request.signal });
        if (load === request) renderTraffic(data);
      } else if (selected === 'releases') {
        const data = await api('/releases', token, { signal: request.signal });
        if (load === request) renderCatalog(data.releases);
      } else {
        const data = await api('/sync/history', token, { signal: request.signal });
        if (load === request) renderHistory(data);
      }
      if (load === request && !quiet) notice();
    } catch (error) {
      if (load === request && error.name !== 'AbortError') {
        if (selected === 'traffic') renderTraffic(null);
        reportError(error);
      }
    } finally {
      if (load === request) {
        load = null;
        byId('refresh').disabled = false;
        byId('workspace').removeAttribute('aria-busy');
      }
    }
  }

  function selectFilterTags(tags) {
    for (const tag of tags) if (tag) knownTags.add(tag);
    byId('tag-options').replaceChildren(...[...knownTags].sort().map(tag => {
      const option = element('option');
      option.value = tag;
      return option;
    }));
  }

  function renderTraffic(data) {
    statistics = data;
    if (data) {
      selectFilterTags([
        ...data.fileDownloads.files.map(row => row.tag),
        ...data.rows.map(row => row.tag),
      ]);
      byId('view-description').textContent = data.period.from + ' 至 ' + data.period.through + '（UTC）';
    } else if (view === 'traffic') {
      byId('view-description').textContent = viewInfo.traffic[1];
    }
    byId('requests').textContent = data ? numberFormat.format(data.summary.requests) : '—';
    byId('downloads').textContent = data ? numberFormat.format(data.downloads) : '—';
    renderVolume('bytes', data?.summary.declaredResponseBytes);
    byId('errors').textContent = data ? numberFormat.format(data.summary.rejectedOrFailedRequests) : '—';
    renderChart(data?.daily ?? []);
    renderTable();
  }

  function renderChart(daily) {
    const highest = Math.max(0, ...daily.map(row => row.requests));
    const bars = byId('chart-bars');
    const value = byId('chart-value');
    const previous = byId('chart-previous');
    const next = byId('chart-next');
    const axis = byId('chart-axis');
    const dates = byId('chart-dates');
    bars.replaceChildren();
    bars.onpointerleave = null;
    axis.replaceChildren();
    dates.replaceChildren();
    value.replaceChildren();
    previous.onclick = null;
    next.onclick = null;
    byId('chart').hidden = !highest;
    byId('chart-controls').hidden = !highest;
    byId('chart-empty').hidden = Boolean(highest);
    byId('chart-empty').textContent = daily.length ? '所选日期内没有请求。' : '等待统计数据。';
    if (!highest) return;

    const targetStep = Math.max(1, highest / 4);
    const magnitude = 10 ** Math.floor(Math.log10(targetStep));
    const step = [1, 2, 2.5, 5, 10].map(unit => Math.ceil(unit * magnitude)).find(unit => unit >= targetStep);
    const scale = 4 * step;
    const axisFormat = scale >= 100_000 ? compactNumber : numberFormat;
    for (let tick = 4; tick >= 0; tick--) axis.append(element('span', axisFormat.format(tick * step)));

    bars.parentElement.style.setProperty('--days', daily.length);
    const lastIndex = daily.length - 1;
    let selected = -1;
    let displayed = -1;
    const buttons = daily.map((row, index) => {
      const button = element('button');
      button.type = 'button';
      button.tabIndex = -1;
      button.setAttribute('aria-label', row.day + '，' + numberFormat.format(row.requests) + ' 次请求');
      button.setAttribute('aria-pressed', 'false');
      const bar = element('span', undefined, row.requests ? 'chart-bar' : 'chart-bar zero');
      bar.style.height = (row.requests * 100 / scale) + '%';
      button.append(bar);
      button.addEventListener('pointermove', event => {
        if (event.pointerType !== 'touch') showDay(index);
      });
      button.addEventListener('focus', () => selectDay(index));
      button.addEventListener('click', () => selectDay(index));
      button.addEventListener('keydown', event => {
        const target = {
          ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: lastIndex,
        }[event.key];
        if (target === undefined) return;
        event.preventDefault();
        buttons[Math.max(0, Math.min(lastIndex, target))].focus();
      });
      return button;
    });

    function showDay(index) {
      if (index === displayed) return;
      buttons[displayed]?.removeAttribute('data-active');
      buttons[index].setAttribute('data-active', '');
      displayed = index;
      const row = daily[index];
      const date = element('time', row.day);
      date.dateTime = row.day;
      value.replaceChildren(date, ' · ', element('strong', numberFormat.format(row.requests)), ' 次请求');
    }

    function selectDay(index) {
      if (index < 0 || index > lastIndex) return;
      if (selected >= 0) {
        buttons[selected].tabIndex = -1;
        buttons[selected].setAttribute('aria-pressed', 'false');
      }
      selected = index;
      buttons[index].tabIndex = 0;
      buttons[index].setAttribute('aria-pressed', 'true');
      previous.setAttribute('aria-disabled', String(index === 0));
      next.setAttribute('aria-disabled', String(index === lastIndex));
      showDay(index);
    }

    bars.append(...buttons);
    bars.onpointerleave = () => showDay(selected);
    previous.onclick = () => selectDay(selected - 1);
    next.onclick = () => selectDay(selected + 1);
    selectDay(lastIndex);
    const ticks = daily.length <= 7 ? daily.length : 5;
    dates.classList.toggle('week', ticks === 7);
    for (let i = 0; i < ticks; i++) {
      const index = ticks === 1 ? 0 : Math.round(i * lastIndex / (ticks - 1));
      const tick = element('span');
      const date = element('time', daily[index].day.slice(5));
      date.dateTime = daily[index].day;
      tick.style.gridColumn = String(index + 1);
      tick.append(date);
      dates.append(tick);
    }
  }

  function tableHead(headers, classes = []) {
    const row = element('tr');
    headers.forEach((name, index) => {
      const cell = element('th', name, classes[index]);
      cell.scope = 'col';
      row.append(cell);
    });
    return row;
  }

  function tableRow(values, classes = []) {
    const row = element('tr');
    values.forEach((value, index) => {
      const cell = element('td', undefined, classes[index]);
      cell.append(value);
      row.append(cell);
    });
    return row;
  }

  function renderTable() {
    const fileTable = table === 'files';
    const columns = fileTable ? fileColumns : requestColumns;
    const classes = columns.map(([, className]) => className);
    const rows = (fileTable ? statistics?.fileDownloads.files : statistics?.rows) ?? [];
    const count = rows.length;
    const pageCount = Math.max(1, Math.ceil(count / pageSize));
    const rowsTruncated = fileTable ? statistics?.fileDownloads.truncated : statistics?.rowsTruncated;
    page = Math.min(page, pageCount - 1);

    for (const button of byId('traffic-tabs').querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.table === table));
    }
    const grid = byId('traffic-table');
    if (grid.dataset.table !== table) byId('traffic-scroll').scrollLeft = 0;
    grid.dataset.table = table;
    grid.hidden = !count;
    const empty = byId('traffic-empty');
    empty.hidden = Boolean(count);
    empty.textContent = statistics ? '所选条件下没有记录。' : '等待统计数据。';
    byId('traffic-head').replaceChildren(tableHead(columns.map(([label]) => label), classes));
    const start = page * pageSize;
    const end = Math.min(start + pageSize, count);
    byId('traffic-rows').replaceChildren(...rows.slice(start, end).map(row => {
      const bytes = formatBytes(row.declaredResponseBytes);
      if (fileTable) return tableRow([row.file || '—', row.tag || '—', numberFormat.format(row.downloads), bytes], classes);
      const status = element('span', row.status, 'http-code');
      status.dataset.family = String(Math.floor(row.status / 100));
      return tableRow([row.day, row.file || '—', status, numberFormat.format(row.requests), bytes,
        numberFormat.format(row.handlerMs) + ' ms', row.route, row.tag || '—', row.method, row.source], classes);
    }));
    byId('traffic-note').textContent = count
      ? '第 ' + numberFormat.format(start + 1) + '–' + numberFormat.format(end) + ' 条 · '
        + (rowsTruncated ? '仅显示前 ' : '共 ') + numberFormat.format(count) + ' 条'
      : '';
    byId('metric-note').textContent = statistics
      ? '完整下载按 GET 200 计数。总响应流量包含 GET 200/206 的声明字节。'
      : '';
    byId('page-number').textContent = (page + 1) + ' / ' + pageCount;
    byId('previous').disabled = page === 0;
    byId('next').disabled = page + 1 >= pageCount;
    byId('next').parentElement.hidden = pageCount <= 1;
  }

  function renderCatalog(data) {
    releases = data ?? [];
    if (data) selectFilterTags(data.map(release => release.tag));
    renderReleaseList();
    if (!data) {
      byId('release-list').replaceChildren(element('p', '等待读取版本目录。', 'empty'));
      byId('release-count').textContent = '';
    }
  }

  function copyButton(label, value) {
    const button = element('button', label);
    button.type = 'button';
    button.addEventListener('click', async () => {
      const currentSession = session;
      try {
        await navigator.clipboard.writeText(value);
        if (currentSession === session && view === 'releases') notice('已' + label + '。');
      } catch {
        if (currentSession === session && view === 'releases') {
          notice('无法访问剪贴板，可手动选取并复制。 ' + value, 'warn');
        }
      }
    });
    return button;
  }

  function renderReleaseList() {
    const query = byId('release-search').value.trim().toLowerCase();
    const list = byId('release-list');
    const previous = list.querySelectorAll('.release');
    const expanded = new Set([...previous].filter(item => item.open).map(item => item.dataset.tag));
    const visible = releases.map(release => ({
      ...release,
      files: release.tag.toLowerCase().includes(query) ? release.files
        : release.files.filter(file => file.name.toLowerCase().includes(query)),
    })).filter(release => release.files.length || release.tag.toLowerCase().includes(query));
    const fileCount = visible.reduce((count, release) => count + release.files.length, 0);
    byId('release-count').textContent = visible.length + ' 个版本 · ' + fileCount + ' 个文件';
    list.replaceChildren(...visible.map((release, index) => {
      const group = element('details', undefined, 'release');
      group.dataset.tag = release.tag;
      group.open = query ? true : (expanded.has(release.tag) || (!previous.length && index === 0));
      const summary = element('summary');
      const heading = element('span', undefined, 'release-heading');
      heading.append(
        element('strong', release.tag),
        element('span', release.prerelease ? '预发布版' : '稳定版', release.prerelease ? 'state warn' : 'state'),
        element('span', '发布 ' + formatTime(release.publishedAt).slice(0, 10) + ' UTC', 'muted'),
        element('span', '镜像 ' + formatTime(release.mirroredAt).slice(0, 10) + ' UTC', 'muted'),
      );
      summary.append(byId('disclosure-icon').content.cloneNode(true), heading);
      const scroll = element('div', undefined, 'table-scroll');
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', release.tag + ' 文件表');
      const releaseTable = element('table');
      const head = element('thead');
      head.append(tableHead(['文件名', '大小', 'SHA-256', '操作']));
      const body = element('tbody');
      for (const file of release.files) {
        const row = tableRow([file.name, formatBytes(file.size)]);
        const checksum = element('code', file.sha256, 'checksum');
        checksum.title = file.sha256;
        const checksumCell = element('td');
        checksumCell.append(checksum);
        const actionCell = element('td');
        const actions = element('div', undefined, 'copy-actions');
        const url = new URL(file.url, window.location.origin);
        actions.append(copyButton('复制校验值', file.sha256), copyButton('复制链接', url.href));
        actionCell.append(actions);
        row.append(checksumCell, actionCell);
        body.append(row);
      }
      releaseTable.append(head, body);
      scroll.append(releaseTable);
      group.append(summary, scroll);
      return group;
    }));
    if (!visible.length) list.append(element('p', query ? '没有匹配的版本或文件。' : '当前没有已校验的镜像版本。', 'empty'));
  }

  function runState(run) {
    if (run.errors.length) return ['有错误', 'error'];
    if (run.pending.length) return ['待续传', 'warn'];
    return ['完成', ''];
  }

  function renderHistory(data) {
    historyActive = data?.active ?? false;
    const runs = data?.runs ?? [];
    const latest = runs[0];
    byId('start-sync').disabled = syncing || historyActive || !data;
    const state = byId('sync-state');
    state.textContent = syncing || historyActive ? '同步进行中' : data ? '空闲' : '等待数据';
    state.className = syncing || historyActive ? 'state warn' : 'state';
    byId('latest-time').textContent = latest ? formatTime(latest.finishedAt) + ' UTC · ' + runState(latest)[0] : '尚无同步结果';
    byId('sync-uploaded').textContent = latest ? numberFormat.format(latest.uploaded) : '—';
    renderVolume('sync-bytes', latest?.uploadedBytes);
    byId('sync-ready').textContent = latest ? numberFormat.format(latest.ready.length) : '—';
    byId('sync-pending').textContent = latest ? numberFormat.format(latest.pending.length) : '—';
    byId('history-note').textContent = data ? '显示 ' + runs.length + ' 轮 · 最多保留 ' + data.limit + ' 轮' : '';

    const history = byId('history');
    const expanded = new Set([...history.querySelectorAll('details[open]')].map(run => run.dataset.run));
    history.replaceChildren();
    if (!runs.length) {
      history.append(element('p', data ? '暂无同步记录。' : '等待读取同步记录。', 'empty'));
      return;
    }
    const header = element('div', undefined, 'history-columns');
    header.append(...['结束时间（UTC）', '触发方式', '状态', '上传文件', '详情'].map(label => element('span', label)));
    history.append(header);
    for (const run of runs) {
      const details = element('details', undefined, 'history-run');
      details.dataset.run = run.startedAt + '/' + run.finishedAt + '/' + run.trigger;
      details.open = expanded.has(details.dataset.run);
      const summary = element('summary');
      const [label, tone] = runState(run);
      const disclosure = element('span', '详情', 'icon-label history-disclosure');
      disclosure.append(byId('disclosure-icon').content.cloneNode(true));
      summary.append(
        element('span', formatTime(run.finishedAt)), element('span', triggerLabels[run.trigger]),
        element('span', label, 'state ' + tone),
        element('span', numberFormat.format(run.uploaded) + ' 个'),
        disclosure,
      );
      const content = element('div', undefined, 'run-details');
      content.append(
        element('p', '开始时间　' + formatTime(run.startedAt) + ' UTC'),
        element('p', '上传体积　' + formatBytes(run.uploadedBytes) + ' · 元数据来源　' + (run.metadataSource || '—')),
        element('p', '就绪版本　' + (run.ready.join('、') || '—')),
        element('p', '待处理版本　' + (run.pending.join('、') || '—')),
      );
      if (run.errors.length) {
        const errors = element('ul');
        for (const error of run.errors) errors.append(element('li', (error.tag || '同步批次') + ' · ' + error.message));
        content.append(element('p', '同步错误'), errors);
      }
      details.append(summary, content);
      history.append(details);
    }
  }

  async function startSync() {
    if (!token || syncing || historyActive) return;
    const currentSession = session;
    syncing = true;
    byId('start-sync').disabled = true;
    byId('sync-state').textContent = '同步进行中';
    byId('sync-state').className = 'state warn';
    notice('已提交同步请求，处理可能持续数分钟。');
    try {
      const result = await api('/sync', token, { method: 'POST', syncResponse: true });
      if (session !== currentSession || view !== 'sync') return;
      if (result.locked) notice('已有同步批次在运行。', 'warn');
      else if (result.errors.length) notice('本轮同步报告 ' + result.errors.length + ' 项错误。详情见同步历史。', 'error');
      else notice('同步完成，上传 ' + result.uploaded + ' 个文件，' + result.pending.length + ' 个版本待处理。');
    } catch (error) {
      if (session === currentSession && (view === 'sync' || error.status === 401)) reportError(error);
    } finally {
      if (session === currentSession) {
        syncing = false;
        if (view !== 'traffic') await refresh({ quiet: true });
      }
    }
  }

  byId('login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const entered = byId('token').value.trim();
    if (!entered) return notice('请输入管理员令牌。', 'error', 'login-error');
    const button = byId('login-button');
    if (button.disabled) return;
    button.disabled = true;
    notice('', '', 'login-error');
    try {
      await api('/status', entered);
      token = entered;
      saveToken(token);
      byId('login-form').reset();
      showConnected(true);
      byId('main').focus();
      await refresh();
    } catch (error) {
      notice(error.status === 401 ? '管理员令牌无效。' : '无法连接管理接口，请稍后重试。', 'error', 'login-error');
    } finally {
      button.disabled = false;
    }
  });

  byId('logout').addEventListener('click', () => resetSession());
  byId('navigation').addEventListener('click', event => {
    const button = event.target.closest('button[data-view]');
    if (!button || button.dataset.view === view) return;
    setView(button.dataset.view);
    refresh();
  });
  byId('period').addEventListener('click', event => {
    const button = event.target.closest('button[data-days]');
    if (!button || Number(button.dataset.days) === days) return;
    days = Number(button.dataset.days);
    page = 0;
    renderPeriod();
    refresh();
  });
  byId('filters').addEventListener('submit', event => {
    event.preventDefault();
    const file = byId('file-filter').value.trim();
    const tag = byId('tag-filter').value.trim();
    filters = {};
    if (file) filters.file = file;
    if (tag) filters.tag = tag;
    byId('reset-filters').hidden = !file && !tag;
    page = 0;
    refresh();
  });
  byId('reset-filters').addEventListener('click', () => {
    byId('filters').reset();
    filters = {};
    page = 0;
    byId('reset-filters').hidden = true;
    byId('file-filter').focus();
    refresh();
  });
  byId('traffic-tabs').addEventListener('click', event => {
    const button = event.target.closest('button[data-table]');
    if (!button || button.dataset.table === table) return;
    table = button.dataset.table;
    page = 0;
    renderTable();
  });
  byId('previous').addEventListener('click', () => { page--; renderTable(); });
  byId('next').addEventListener('click', () => { page++; renderTable(); });
  const scroll = byId('traffic-scroll');
  const scrollHint = byId('traffic-scroll-hint');
  const tableResize = new ResizeObserver(() => {
    const overflow = scroll.scrollWidth > scroll.clientWidth;
    scrollHint.hidden = !overflow;
    if (overflow) {
      scroll.tabIndex = 0;
      scroll.setAttribute('aria-describedby', scrollHint.id);
    } else {
      scroll.removeAttribute('tabindex');
      scroll.removeAttribute('aria-describedby');
    }
  });
  tableResize.observe(scroll);
  tableResize.observe(byId('traffic-table'));
  byId('release-search').addEventListener('input', renderReleaseList);
  byId('refresh').addEventListener('click', () => refresh());
  byId('start-sync').addEventListener('click', startSync);
  setInterval(() => {
    if (!document.hidden && token && view === 'sync' && (historyActive || syncing) && !load) refresh({ quiet: true });
  }, 15_000);

  setView('traffic');
  showConnected(Boolean(token));
  if (token) refresh();
})();`;
