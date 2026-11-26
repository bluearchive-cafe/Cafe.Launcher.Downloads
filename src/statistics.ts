export interface RequestMetric {
  route: string;
  tag: string;
  file: string;
  method: string;
  source: string;
  status: number;
  responseBytes: number;
  durationMs: number;
}

// Atomic upsert avoids the lost updates of read/modify/write counters. No raw
// IP addresses, headers, query strings, user identifiers or per-user rows.
export async function recordRequest(db: D1Database, metric: RequestMetric): Promise<void> {
  await db.prepare(`
    INSERT INTO traffic_daily (day, route, tag, file, method, source, status, requests, response_bytes, handler_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    ON CONFLICT (day, route, tag, file, method, source, status) DO UPDATE SET
      requests = requests + 1,
      response_bytes = response_bytes + excluded.response_bytes,
      handler_ms = handler_ms + excluded.handler_ms
  `).bind(
    new Date().toISOString().slice(0, 10), metric.route, metric.tag, metric.file,
    metric.method, metric.source, metric.status, metric.responseBytes, metric.durationMs,
  ).run();
}

export interface StatisticsFilter {
  days: number;
  tag?: string;
  file?: string;
}

interface DailyTraffic {
  day: string;
  requests: number;
  declaredResponseBytes: number;
  rejectedOrFailedRequests: number;
  downloads: number;
}

const dayMs = 86_400_000;
const rowLimit = 500;
const fileLimit = 200;

export async function readStatistics(db: D1Database, { days, tag, file }: StatisticsFilter) {
  const now = Date.now();
  const dates = Array.from({ length: days }, (_, index) =>
    new Date(now - (days - 1 - index) * dayMs).toISOString().slice(0, 10),
  );
  const from = dates[0];
  const through = dates[dates.length - 1];
  const predicates = ['day BETWEEN ? AND ?'];
  const values = [from, through];
  if (tag) {
    predicates.push('tag = ?');
    values.push(tag);
  }
  if (file) {
    predicates.push('instr(lower(file), lower(?)) > 0');
    values.push(file);
  }
  const where = predicates.join(' AND ');
  const fullDownload = "route = 'download' AND method = 'GET' AND status = 200";
  // Use a D1 batch so the chart and both tables read the same snapshot.
  const [dailyRows, rows, fileDownloads] = await db.batch([
    db.prepare(`SELECT day, SUM(requests) AS requests, SUM(response_bytes) AS declaredResponseBytes,
      SUM(CASE WHEN status >= 400 THEN requests ELSE 0 END) AS rejectedOrFailedRequests,
      SUM(CASE WHEN ${fullDownload} THEN requests ELSE 0 END) AS downloads
      FROM traffic_daily WHERE ${where} GROUP BY day`).bind(...values),
    db.prepare(`SELECT day, route, tag, file, method, source, status, requests,
      response_bytes AS declaredResponseBytes, handler_ms AS handlerMs
      FROM traffic_daily WHERE ${where}
      ORDER BY day DESC, requests DESC, route, tag, file, method, source, status LIMIT ?`).bind(...values, rowLimit + 1),
    db.prepare(`SELECT tag, file,
      SUM(CASE WHEN ${fullDownload} THEN requests ELSE 0 END) AS downloads,
      SUM(CASE WHEN ${fullDownload} THEN response_bytes ELSE 0 END) AS declaredResponseBytes
      FROM traffic_daily WHERE ${where} AND route = 'download' AND status <> 429
      GROUP BY tag, file ORDER BY downloads DESC, declaredResponseBytes DESC, tag, file LIMIT ?`).bind(...values, fileLimit + 1),
  ]);
  const byDay = new Map((dailyRows as D1Result<DailyTraffic>).results.map(row => [row.day, row]));
  const daily = dates.map(day => byDay.get(day) ?? {
    day, requests: 0, declaredResponseBytes: 0, rejectedOrFailedRequests: 0, downloads: 0,
  });
  const totals = daily.reduce((acc, row) => ({
    requests: acc.requests + row.requests,
    declaredResponseBytes: acc.declaredResponseBytes + row.declaredResponseBytes,
    rejectedOrFailedRequests: acc.rejectedOrFailedRequests + row.rejectedOrFailedRequests,
    downloads: acc.downloads + row.downloads,
  }), { requests: 0, declaredResponseBytes: 0, rejectedOrFailedRequests: 0, downloads: 0 });
  const { downloads, ...summary } = totals;
  return {
    window: `${days} UTC calendar days including today`,
    period: { from, through, days },
    filters: { tag: tag ?? null, file: file ?? null },
    byteMetric: 'Declared response bytes for GET 200/206; not confirmed delivered bytes or completed downloads',
    downloadMetric: 'Completed full-file GET 200 responses, including edge cache hits; Range 206, HEAD, conditional responses and failures are excluded',
    summary, downloads, daily,
    rows: rows.results.slice(0, rowLimit), rowLimit, rowsTruncated: rows.results.length > rowLimit,
    fileDownloads: {
      files: fileDownloads.results.slice(0, fileLimit), limit: fileLimit, truncated: fileDownloads.results.length > fileLimit,
    },
  };
}
