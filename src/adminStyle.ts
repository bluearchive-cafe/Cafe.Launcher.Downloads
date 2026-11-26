export const ADMIN_STYLE = String.raw`:root {
  color-scheme: light;
  --background: #f4f5f1;
  --sidebar: #f6f5ef;
  --surface: #fff;
  --ink: #14221a;
  --muted: #505d54;
  --line: #d9ded5;
  --table-head: #ecefe8;
  --green: #1c5e46;
  --green-dark: #144b37;
  --selected: #dce8d9;
  --serif: Georgia, "Noto Serif SC", "Songti SC", SimSun, serif;
  font: 15px/1.5 "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  color: var(--ink);
  background: var(--background);
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
body { margin: 0; }
a { color: var(--green); }
button, input { font: inherit; }
button {
  min-height: 38px; padding: 6px 14px; border: 1px solid var(--green);
  border-radius: 5px; color: var(--green-dark); background: var(--surface);
  cursor: pointer; white-space: nowrap;
}
button:hover:not(:disabled) { background: #edf4ec; }
button:disabled { cursor: default; opacity: .55; }
:focus-visible { outline: 2px solid #237554; outline-offset: 3px; }
button.primary, .segments button[aria-pressed="true"] { color: white; background: var(--green); }
button.primary:hover:not(:disabled) { background: var(--green-dark); }
input {
  width: 100%; min-width: 0; min-height: 38px; padding: 7px 11px;
  color: var(--ink); background: var(--surface); border: 1px solid #aebbb1; border-radius: 5px;
}
input::placeholder { color: #5d6b61; }
h1, h2, p, dl, dd { margin: 0; }
h1, h2, .brand strong { font-family: var(--serif); line-height: 1.15; }
h1 { font-size: clamp(34px, 4vw, 49px); letter-spacing: -.03em; }
h2 { font-size: 23px; }
.muted { color: var(--muted); }
.icon { display: inline-flex; flex: none; width: 16px; height: 16px; }
.icon svg { width: 100%; height: 100%; }
.icon-label { display: inline-flex; align-items: center; gap: 6px; }
.skip { position: absolute; top: 8px; left: 8px; padding: 8px; background: var(--surface); transform: translateY(-150%); z-index: 2; }
.skip:focus { transform: none; }
.layout { display: grid; grid-template-columns: 250px minmax(0, 1fr); min-height: 100vh; }
.sidebar {
  position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column;
  padding: 28px 15px 17px; background: var(--sidebar); border-right: 1px solid var(--line);
}
.brand { display: flex; align-items: center; gap: 15px; padding: 6px 9px 34px; }
.brand strong { display: block; font-size: 22px; white-space: nowrap; }
.brand div span { display: block; margin-top: 3px; }
.brand-mark {
  display: grid; place-items: center; width: 44px; height: 44px; flex: none;
  border-radius: 7px; background: var(--green); color: white;
}
.brand-icon { width: 24px; height: 24px; }
.sidebar nav, .sidebar-footer { display: grid; gap: 6px; padding-top: 14px; border-top: 1px solid var(--line); }
.sidebar-footer { margin-top: auto; }
.sidebar button, .sidebar a {
  display: flex; align-items: center; gap: 17px; width: 100%; min-height: 46px;
  padding: 10px 15px; border: 0; border-radius: 5px; text-align: left;
  color: var(--ink); background: transparent; text-decoration: none; font-size: 16px;
}
.sidebar [aria-current], .sidebar [aria-current]:hover:not(:disabled) { background: var(--selected); font-weight: 700; }
.sidebar a:hover, .sidebar button:hover:not(:disabled) { background: #e9eee5; }
.nav-icon { width: 20px; height: 20px; color: var(--green-dark); }
main { width: 100%; max-width: 1720px; padding: 24px 26px 32px; }
.page-header {
  display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap;
  gap: 16px 24px; margin-bottom: 24px;
}
.page-header p { margin-top: 8px; }
.actions { display: flex; align-items: center; flex-wrap: wrap; gap: 10px 20px; }
.segments { display: inline-flex; }
.segments button { border-radius: 0; min-width: 65px; }
.segments button + button { border-left: 0; }
.segments button:first-child { border-radius: 5px 0 0 5px; }
.segments button:last-child { border-radius: 0 5px 5px 0; }
.panel { border: 1px solid var(--line); border-radius: 6px; background: var(--surface); }
.metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); padding: 19px 0; }
.metrics > div { padding: 0 clamp(12px, 2vw, 31px); }
.metrics > div + div { border-left: 1px solid var(--line); }
.metrics dt { color: var(--muted); }
.metrics dd { margin-top: 3px; font: bold clamp(25px, 3.2vw, 44px)/1.12 var(--serif); font-variant-numeric: lining-nums tabular-nums; overflow-wrap: anywhere; }
.metric-unit { font-size: .62em; white-space: pre; }
.chart-panel, .data-panel { padding: 16px 18px; }
.chart-panel, .sync-overview { margin-bottom: 18px; }
#traffic > .metrics { margin-bottom: 18px; }
.chart-header, .section-header, .sync-heading, .table-footer {
  display: flex; align-items: baseline; flex-wrap: wrap; justify-content: space-between; gap: 8px 16px;
}
.chart-panel { container-type: inline-size; }
.chart-header { align-items: center; margin-bottom: 16px; }
.chart-controls { display: flex; align-items: center; gap: 8px; }
.chart-controls button {
  display: grid; place-items: center; width: 34px; min-height: 34px; padding: 0; border-color: var(--line);
}
.chart-controls button[aria-disabled="true"] { background: var(--surface); cursor: default; opacity: .5; }
#chart-value { min-width: 18ch; color: var(--muted); text-align: center; font-size: .87rem; font-variant-numeric: tabular-nums; }
#chart-value strong { color: var(--ink); }
.chart {
  --plot-height: 208px; display: grid; grid-template-columns: max-content minmax(0, 1fr);
  gap: 10px; padding-top: 6px;
}
.chart-axis {
  display: flex; flex-direction: column; justify-content: space-between; align-items: end;
  height: calc(var(--plot-height) + 14px); margin-top: -7px; color: var(--muted);
  font-size: .8rem; line-height: 14px; font-variant-numeric: tabular-nums;
}
.chart-bars, .chart-dates { display: grid; grid-template-columns: repeat(var(--days), minmax(0, 1fr)); }
.chart-bars {
  height: var(--plot-height); box-shadow: inset 1px 0 #aebbb1, inset 0 -1px #aebbb1;
  background: repeating-linear-gradient(to bottom, var(--line) 0 1px, transparent 1px 25%);
}
.chart-bars button {
  display: flex; align-items: end; justify-content: center; min-width: 0; min-height: 0;
  height: 100%; border: 0; border-bottom: 1px solid transparent; border-radius: 0; padding: 0; background: transparent;
}
.chart-bar {
  width: min(68%, 44px); min-width: 1px; min-height: 2px; border-radius: 3px 3px 0 0; background: #6e9784;
}
.chart-bar.zero { min-height: 0; }
.chart-bars button:hover:not([data-active]) { background: transparent; }
.chart-bars button[data-active] { background: rgb(28 94 70 / .08); }
.chart-bars button[data-active] .chart-bar { background: var(--green-dark); }
.chart-bars button[data-active] .zero { min-height: 2px; }
.chart-bars button:focus-visible { outline-offset: -1px; z-index: 1; }
.chart-dates { height: 24px; color: var(--muted); font-size: .8rem; font-variant-numeric: tabular-nums; }
.chart-dates > span { position: relative; }
.chart-dates > span::before { content: ''; position: absolute; left: 50%; width: 1px; height: 4px; background: #aebbb1; }
.chart-dates time { position: absolute; top: 6px; left: 50%; transform: translateX(-50%); white-space: nowrap; }
.chart-dates > :is(:first-child, :last-child) time {
  left: 0; width: 100%; min-width: max-content; text-align: center; transform: none;
}
.chart-dates > :last-child:not(:first-child) time { left: auto; right: 0; }
@container (max-width: 350px) {
  .chart-dates.week > :nth-child(even) { display: none; }
}
.tabs { display: flex; gap: 14px; border-bottom: 1px solid var(--line); }
.tabs button { border: 0; border-bottom: 3px solid transparent; border-radius: 0; padding: 4px 15px 10px; font-size: 16px; }
.tabs button[aria-pressed="true"] { border-color: var(--green); font-weight: 700; }
.filters { display: flex; align-items: end; flex-wrap: wrap; gap: 10px 16px; margin: 16px 0; }
.filters label { display: flex; align-items: center; gap: 10px; flex: 1 1 210px; }
.filters label input { flex: 1 1 120px; }
#filters { gap: 10px 12px; }
#filters label { display: grid; gap: 4px; font-size: .87rem; font-weight: 600; }
#filters input { font-weight: 400; }
.catalog-filter { margin-top: 0; }
.catalog-filter p { align-self: center; }
.table-scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; text-align: left; font-variant-numeric: tabular-nums; }
th, td { padding: 8px 12px; border-bottom: 1px solid var(--line); white-space: nowrap; }
th { background: var(--table-head); font-weight: 600; }
td:first-child { color: var(--ink); }
#traffic-scroll { border: 1px solid var(--line); border-radius: 6px; }
#traffic-table { min-width: 26rem; table-layout: fixed; font-size: .9rem; }
#traffic-table[data-table="requests"] { min-width: 60rem; }
#traffic-table th, #traffic-table td { padding: 9px 10px; text-align: left; }
#traffic-table .num { text-align: right; }
#traffic-table .traffic-status { text-align: center; }
#traffic-table .traffic-file, #traffic-table .traffic-version, #traffic-table td.traffic-route, #traffic-table td.num {
  white-space: normal; overflow-wrap: anywhere;
}
#traffic-table td { background: var(--row-bg); }
#traffic-table tbody tr { --row-bg: var(--surface); }
#traffic-table tbody tr:nth-child(even) { --row-bg: #f6f8f5; }
#traffic-table tbody tr:hover { --row-bg: #ebf2eb; }
#traffic-table tbody tr:last-child td { border-bottom: 0; }
#traffic-table .traffic-date { position: sticky; inset-inline-start: 0; z-index: 1; width: 6.75rem; }
#traffic-table .traffic-version { width: 5rem; }
#traffic-table .traffic-status, #traffic-table .traffic-method, #traffic-table .traffic-source { width: 4.1rem; }
#traffic-table .traffic-count { width: 5rem; }
#traffic-table .traffic-bytes { width: 6.7rem; }
#traffic-table[data-table="files"] .traffic-bytes { width: 7rem; }
#traffic-table .traffic-duration { width: 7.25rem; }
#traffic-table .traffic-route { width: 7rem; }
.http-code { display: inline-block; min-width: 3.2ch; padding: 1px 5px; border-radius: 4px; background: #e5ebe7; color: #3e5247; }
.http-code[data-family="2"] { background: #e3efe6; color: var(--green-dark); }
.http-code[data-family="4"] { background: #f7ecd5; color: #674907; }
.http-code[data-family="5"] { background: #f9e6e3; color: #8b302d; }
.scroll-hint { margin-bottom: 6px; font-size: .8rem; }
.table-footer { margin-top: 13px; }
.table-footer p, .footnote { font-size: 13px; }
.footnote { margin-top: 7px; }
.pagination { display: flex; align-items: center; gap: 9px; }
.pagination button { min-height: 33px; padding: 4px 9px; border-color: var(--line); }
#page-number { border-radius: 5px; padding: 5px 10px; color: white; background: var(--green); font-variant-numeric: tabular-nums; }
.empty { padding: 24px 12px; color: var(--muted); text-align: center; }
.release {
  margin-top: 12px; border: 1px solid var(--line); border-radius: 6px;
}
.release[open] { border-color: #97ad9e; }
.release summary, .history-run summary { cursor: pointer; list-style: none; }
.release summary::-webkit-details-marker, .history-run summary::-webkit-details-marker { display: none; }
.release summary:hover, .history-run summary:hover { background: #f4f7f2; }
.release summary { display: flex; align-items: center; gap: 8px; padding: 11px 14px; }
.release-heading { display: flex; align-items: center; flex-wrap: wrap; gap: 7px 16px; min-width: 0; }
.disclosure-icon { color: var(--green-dark); }
details[open] > summary .disclosure-icon { transform: rotate(90deg); }
.release-heading strong { font: bold 21px/1.25 var(--serif); overflow-wrap: anywhere; }
.release .table-scroll { margin: 0 12px 12px; }
.state { display: inline-block; border-radius: 5px; padding: 3px 8px; background: var(--selected); color: var(--green-dark); font-size: 13px; }
.state.warn { background: #f7efd9; color: #674907; }
.state.error { background: #f9e9e7; color: #8b302d; }
.checksum { display: inline-block; max-width: 25ch; overflow: hidden; text-overflow: ellipsis; vertical-align: middle; }
.copy-actions { display: flex; gap: 6px; }
.copy-actions button { min-height: 32px; padding: 4px 8px; border-color: var(--line); }
.sync-overview { padding-top: 15px; }
.sync-heading { margin: 0 18px; padding-bottom: 12px; border-bottom: 1px solid var(--line); }
.sync-heading p { font-size: 13px; margin-top: 5px; }
.section-header { margin-bottom: 14px; }
.history-run { border-bottom: 1px solid var(--line); }
.history-columns, .history-run summary {
  display: grid; grid-template-columns: minmax(152px, 1.5fr) 1fr 1fr 1fr auto; gap: 12px; align-items: center;
  padding: 8px 12px; font-variant-numeric: tabular-nums;
}
.history-columns { background: var(--table-head); border-radius: 4px; }
.history-disclosure { color: var(--green-dark); }
.history-run .state { justify-self: start; }
.run-details { margin: 3px 12px 12px; padding: 11px 14px; background: #f4f6f1; border-radius: 4px; overflow-wrap: anywhere; }
.run-details p + p { margin-top: 4px; }
.run-details ul { margin: 4px 0 0; padding-left: 20px; color: #8b302d; }
.notice { margin-bottom: 15px; padding: 9px 12px; background: #e7f0e5; border-radius: 5px; color: var(--green-dark); overflow-wrap: anywhere; }
.notice.warn { background: #f7efd9; color: #674907; }
.notice.error { background: #f9e9e7; color: #8b302d; }
.login { display: grid; place-items: center; min-height: calc(100vh - 56px); }
.login-panel { display: grid; gap: 12px; width: min(100%, 450px); padding: clamp(20px, 5vw, 35px); }
.login-panel label { margin-top: 9px; }
.login-panel button { justify-self: start; min-width: 92px; }
.login-panel .notice { margin-bottom: 0; }
@media (max-width: 960px) {
  .layout { grid-template-columns: 195px minmax(0, 1fr); }
  .brand { gap: 9px; padding-left: 0; }
  .brand strong { font-size: 18px; }
  .brand-mark { width: 39px; height: 39px; }
  main { padding: 22px 18px 28px; }
}
@media (max-width: 700px) {
  .layout { display: block; }
  .sidebar { position: static; height: auto; padding: 12px 14px 8px; border-right: 0; border-bottom: 1px solid var(--line); }
  .brand { padding: 0 0 10px; }
  .brand div span { font-size: 12px; margin-top: 0; }
  .sidebar nav { grid-template-columns: repeat(3, 1fr); gap: 3px; padding-top: 6px; }
  .sidebar-footer { display: flex; gap: 6px; margin-top: 5px; padding-top: 4px; border-top: 0; }
  .sidebar button, .sidebar a { gap: 6px; min-height: 38px; padding: 6px 7px; font-size: 13px; justify-content: center; }
  .sidebar-footer button, .sidebar-footer a { width: auto; min-height: 32px; }
  .nav-icon { width: 18px; height: 18px; }
  main { padding: 18px 12px 26px; }
  .page-header { margin-bottom: 16px; }
  .chart-panel, .data-panel { padding: 13px 11px; }
  .chart { --plot-height: 156px; }
  .chart-controls button { width: 38px; min-height: 38px; }
  .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 12px 0; }
  .metrics > div { padding: 5px 12px; }
  .metrics > div:nth-child(3) { border-left: 0; }
  .metrics > div:nth-child(n+3) { margin-top: 7px; border-top: 1px solid var(--line); padding-top: 8px; }
  .filters label { display: grid; gap: 4px; flex: 1 1 120px; }
  .history-columns { display: none; }
  .history-run summary { grid-template-columns: minmax(0, 1fr) auto; gap: 4px 15px; }
  .history-disclosure { grid-column: 1 / -1; }
  .login { min-height: 62vh; }
}
`;
