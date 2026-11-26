-- Preserve the UTC-day statistics without breaking the previous Worker during
-- rollout: copy instead of rename, so traffic_daily stays writable until the
-- new version is verified. The copy is idempotent for repeat runs.
CREATE TABLE IF NOT EXISTS traffic_daily_utc_archive (
  day TEXT NOT NULL,
  route TEXT NOT NULL,
  tag TEXT NOT NULL,
  file TEXT NOT NULL,
  method TEXT NOT NULL,
  source TEXT NOT NULL,
  status INTEGER NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0,
  response_bytes INTEGER NOT NULL DEFAULT 0,
  handler_ms INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, route, tag, file, method, source, status)
) WITHOUT ROWID;

INSERT OR IGNORE INTO traffic_daily_utc_archive
  (day, route, tag, file, method, source, status, requests, response_bytes, handler_ms)
SELECT day, route, tag, file, method, source, status, requests, response_bytes, handler_ms
FROM traffic_daily;
