-- Booking requests. One row = one user's wish ("book me any slot in May
-- 2026 between 09:00 and 12:00 with this profile data"). Worker iterates
-- pending rows, fills the form on a match.
CREATE TABLE IF NOT EXISTS requests (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  status            TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending','booking','booked','failed','cancelled')),
  prefecture_url    TEXT NOT NULL,
  profile           TEXT NOT NULL,                  -- JSON
  filters           TEXT NOT NULL DEFAULT '{}',     -- JSON
  auto_submit       INTEGER NOT NULL DEFAULT 0,     -- 0/1
  attempts          INTEGER NOT NULL DEFAULT 0,
  max_attempts      INTEGER NOT NULL DEFAULT 5,
  booked_slot       TEXT,                           -- "2026-05-12 08:30"
  booked_at         TEXT,
  last_error        TEXT,
  telegram_chat_id  TEXT
);

CREATE INDEX IF NOT EXISTS idx_requests_status_url
  ON requests (status, prefecture_url);

CREATE INDEX IF NOT EXISTS idx_requests_created
  ON requests (created_at DESC);

-- Slot snapshots. One row = one polling cycle on one URL. Slots are stored
-- as a JSON array because per-slot rows would explode (up to 50 slots × every
-- 30s = 144k rows/day per URL).
CREATE TABLE IF NOT EXISTS slot_snapshots (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  observed_at         TEXT NOT NULL DEFAULT (datetime('now')),
  prefecture_url      TEXT NOT NULL,
  slots               TEXT NOT NULL,                -- JSON array
  slots_count         INTEGER NOT NULL,
  matched_request_ids TEXT,                         -- JSON array of request ids
  duration_ms         INTEGER                       -- how long the cycle took
);

CREATE INDEX IF NOT EXISTS idx_snapshots_url_time
  ON slot_snapshots (prefecture_url, observed_at DESC);

CREATE INDEX IF NOT EXISTS idx_snapshots_time
  ON slot_snapshots (observed_at DESC);

-- Event log. Anything worth showing in the UI or paging the user about:
-- worker started/stopped, captcha failed, booking succeeded, etc.
CREATE TABLE IF NOT EXISTS events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  level       TEXT NOT NULL CHECK (level IN ('info','warn','error')),
  type        TEXT NOT NULL,
  request_id  INTEGER,
  message     TEXT,
  payload     TEXT,                                 -- JSON
  FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_events_time
  ON events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_events_request
  ON events (request_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_events_level
  ON events (level, created_at DESC);

CREATE TRIGGER IF NOT EXISTS requests_touch_updated_at
AFTER UPDATE ON requests
FOR EACH ROW
BEGIN
  UPDATE requests SET updated_at = datetime('now') WHERE id = OLD.id;
END;
