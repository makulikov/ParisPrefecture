'use strict';

const { getDb } = require('./index');
const config = require('../config');

// ───────── helpers ─────────

function rowToRequest(row) {
  if (!row) return null;
  return {
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    status: row.status,
    prefectureUrl: row.prefecture_url,
    profile: JSON.parse(row.profile),
    filters: JSON.parse(row.filters),
    autoSubmit: !!row.auto_submit,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    bookedSlot: row.booked_slot,
    bookedAt: row.booked_at,
    lastError: row.last_error,
    telegramChatId: row.telegram_chat_id,
  };
}

function rowToSnapshot(row) {
  if (!row) return null;
  return {
    id: row.id,
    observedAt: row.observed_at,
    prefectureUrl: row.prefecture_url,
    slots: JSON.parse(row.slots),
    slotsCount: row.slots_count,
    matchedRequestIds: row.matched_request_ids ? JSON.parse(row.matched_request_ids) : [],
    durationMs: row.duration_ms,
  };
}

function rowToEvent(row) {
  if (!row) return null;
  return {
    id: row.id,
    createdAt: row.created_at,
    level: row.level,
    type: row.type,
    requestId: row.request_id,
    message: row.message,
    payload: row.payload ? JSON.parse(row.payload) : null,
  };
}

// ───────── requests ─────────

function createRequest({
  prefectureUrl,
  profile,
  filters = {},
  autoSubmit = false,
  maxAttempts = 5,
  telegramChatId = null,
}) {
  const stmt = getDb().prepare(`
    INSERT INTO requests
      (prefecture_url, profile, filters, auto_submit, max_attempts, telegram_chat_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    prefectureUrl,
    JSON.stringify(profile),
    JSON.stringify(filters),
    autoSubmit ? 1 : 0,
    maxAttempts,
    telegramChatId,
  );
  return getRequest(info.lastInsertRowid);
}

function getRequest(id) {
  return rowToRequest(getDb().prepare('SELECT * FROM requests WHERE id = ?').get(id));
}

function listRequests({ status, limit = 200, offset = 0 } = {}) {
  let sql = 'SELECT * FROM requests';
  const params = [];
  if (status) {
    sql += ' WHERE status = ?';
    params.push(status);
  }
  sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);
  return getDb().prepare(sql).all(...params).map(rowToRequest);
}

function listPendingRequests() {
  return getDb()
    .prepare("SELECT * FROM requests WHERE status = 'pending' ORDER BY created_at ASC")
    .all()
    .map(rowToRequest);
}

function listPendingUrls() {
  return getDb()
    .prepare("SELECT DISTINCT prefecture_url FROM requests WHERE status = 'pending'")
    .all()
    .map((r) => r.prefecture_url);
}

function updateRequest(id, patch) {
  const fields = [];
  const params = [];
  const map = {
    status: 'status',
    bookedSlot: 'booked_slot',
    bookedAt: 'booked_at',
    lastError: 'last_error',
    autoSubmit: 'auto_submit',
    maxAttempts: 'max_attempts',
    telegramChatId: 'telegram_chat_id',
  };
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'profile' || k === 'filters') {
      fields.push(`${k} = ?`);
      params.push(JSON.stringify(v));
    } else if (map[k] !== undefined) {
      fields.push(`${map[k]} = ?`);
      params.push(typeof v === 'boolean' ? (v ? 1 : 0) : v);
    }
  }
  if (fields.length === 0) return getRequest(id);
  params.push(id);
  getDb().prepare(`UPDATE requests SET ${fields.join(', ')} WHERE id = ?`).run(...params);
  return getRequest(id);
}

function incrementAttempts(id) {
  getDb().prepare('UPDATE requests SET attempts = attempts + 1 WHERE id = ?').run(id);
  return getRequest(id);
}

function cancelRequest(id) {
  return updateRequest(id, { status: 'cancelled' });
}

// ───────── slot snapshots ─────────

function recordSnapshot({ prefectureUrl, slots, matchedRequestIds = [], durationMs = null }) {
  const stmt = getDb().prepare(`
    INSERT INTO slot_snapshots
      (prefecture_url, slots, slots_count, matched_request_ids, duration_ms)
    VALUES (?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    prefectureUrl,
    JSON.stringify(slots),
    slots.length,
    matchedRequestIds.length ? JSON.stringify(matchedRequestIds) : null,
    durationMs,
  );
  return info.lastInsertRowid;
}

function listSnapshots({ url, since, limit = 100 } = {}) {
  let sql = 'SELECT * FROM slot_snapshots';
  const params = [];
  const where = [];
  if (url) { where.push('prefecture_url = ?'); params.push(url); }
  if (since) { where.push('observed_at >= ?'); params.push(since); }
  if (where.length) sql += ' WHERE ' + where.join(' AND ');
  sql += ' ORDER BY observed_at DESC LIMIT ?';
  params.push(limit);
  return getDb().prepare(sql).all(...params).map(rowToSnapshot);
}

// ───────── events ─────────

function recordEvent({ level = 'info', type, requestId = null, message = null, payload = null }) {
  const stmt = getDb().prepare(`
    INSERT INTO events (level, type, request_id, message, payload)
    VALUES (?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    level,
    type,
    requestId,
    message,
    payload ? JSON.stringify(payload) : null,
  );
  return info.lastInsertRowid;
}

function listEvents({ level, requestId, type, limit = 200 } = {}) {
  let sql = 'SELECT * FROM events';
  const params = [];
  const where = [];
  if (level) { where.push('level = ?'); params.push(level); }
  if (requestId !== undefined && requestId !== null) {
    where.push('request_id = ?');
    params.push(requestId);
  }
  if (type) { where.push('type = ?'); params.push(type); }
  if (where.length) sql += ' WHERE ' + where.join(' AND ');
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);
  return getDb().prepare(sql).all(...params).map(rowToEvent);
}

// ───────── retention ─────────

function pruneOldSnapshots() {
  const days = config.db.slotHistoryDays;
  return getDb()
    .prepare(`DELETE FROM slot_snapshots WHERE observed_at < datetime('now', ?)`)
    .run(`-${days} days`).changes;
}

function pruneOldEvents() {
  const days = config.db.eventHistoryDays;
  return getDb()
    .prepare(`DELETE FROM events WHERE created_at < datetime('now', ?)`)
    .run(`-${days} days`).changes;
}

// ───────── stats ─────────

function counts() {
  const db = getDb();
  const byStatus = db.prepare(
    'SELECT status, COUNT(*) AS n FROM requests GROUP BY status'
  ).all();
  const total = byStatus.reduce((acc, r) => acc + r.n, 0);
  const result = { total, pending: 0, booking: 0, booked: 0, failed: 0, cancelled: 0 };
  for (const r of byStatus) result[r.status] = r.n;
  return result;
}

module.exports = {
  createRequest,
  getRequest,
  listRequests,
  listPendingRequests,
  listPendingUrls,
  updateRequest,
  incrementAttempts,
  cancelRequest,
  recordSnapshot,
  listSnapshots,
  recordEvent,
  listEvents,
  pruneOldSnapshots,
  pruneOldEvents,
  counts,
};
