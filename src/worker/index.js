'use strict';

const config = require('../config');
const logger = require('../logger');
const queries = require('../db/queries');
const { launch, close } = require('./browser');
const { collectSlots } = require('./pages');
const { bookSlot } = require('./booker');
const { slotMatches, sleep } = require('./utils');
const telegram = require('../notify/telegram');

let stopFlag = false;
let running = false;
let browserHandle = null;

async function runOneCycle() {
  const urls = queries.listPendingUrls();
  if (urls.length === 0) {
    logger.debug('no pending requests — nothing to poll');
    return;
  }

  if (!browserHandle) browserHandle = await launch();
  const { page } = browserHandle;

  for (const url of urls) {
    if (stopFlag) break;
    try {
      const { slots, durationMs, aborted, reachedPage } = await collectSlots(page, url);
      const matched = matchPendingToSlots(url, slots);
      queries.recordSnapshot({
        prefectureUrl: url,
        slots,
        matchedRequestIds: matched.map((m) => m.request.id),
        durationMs,
      });
      if (aborted) {
        queries.recordEvent({
          level: 'warn',
          type: 'cycle_aborted',
          message: `aborted at ${reachedPage} (${aborted})`,
          payload: { url },
        });
        continue;
      }
      logger.info({ url, slots: slots.length, matched: matched.length }, 'cycle done');
      for (const m of matched) {
        if (stopFlag) break;
        await attemptBooking(page, m.request, m.slot);
      }
    } catch (err) {
      logger.error({ err, url }, 'cycle failed');
      queries.recordEvent({
        level: 'error',
        type: 'cycle_error',
        message: err.message,
        payload: { url, stack: err.stack?.split('\n').slice(0, 5).join('\n') },
      });
      // Recreate the browser on hard failures so we don't loop in a bad state.
      try { await close(browserHandle.browser); } catch {}
      browserHandle = null;
      break;
    }
  }
}

function matchPendingToSlots(url, slots) {
  if (slots.length === 0) return [];
  const requests = queries.listPendingRequests().filter((r) => r.prefectureUrl === url);
  const matches = [];
  for (const r of requests) {
    const slot = slots.find((s) => slotMatches(s, r.filters));
    if (slot) matches.push({ request: r, slot });
  }
  return matches;
}

async function attemptBooking(page, request, slot) {
  queries.updateRequest(request.id, { status: 'booking' });
  queries.recordEvent({
    level: 'info',
    type: 'booking_started',
    requestId: request.id,
    message: `match: ${slot.date || '?'} ${slot.time}`,
  });
  const result = await bookSlot(page, request, slot);
  if (result.ok) {
    const updated = queries.updateRequest(request.id, {
      status: 'booked',
      bookedSlot: `${slot.date || ''} ${slot.time}`.trim(),
      bookedAt: new Date().toISOString(),
      lastError: null,
    });
    queries.recordEvent({
      level: 'info',
      type: 'booked',
      requestId: request.id,
      message: `booked ${slot.time} on ${slot.date || '?'}`,
    });
    telegram.notifyBooked(updated, slot).catch(() => {});
    return;
  }

  // Special-case the "form filled, waiting for human" path. Attempts counter
  // doesn't move because the user is expected to act.
  if (result.error === 'awaiting_manual_submit') {
    queries.updateRequest(request.id, {
      status: 'booking',
      lastError: 'awaiting_manual_submit',
    });
    telegram.notifyManualNeeded(request).catch(() => {});
    return;
  }

  const updated = queries.incrementAttempts(request.id);
  const failed = updated.attempts >= updated.maxAttempts;
  const fresh = queries.updateRequest(request.id, {
    status: failed ? 'failed' : 'pending',
    lastError: result.error || 'unknown',
  });
  queries.recordEvent({
    level: 'error',
    type: failed ? 'booking_failed' : 'booking_retry',
    requestId: request.id,
    message: result.error || 'unknown error',
  });
  if (failed) telegram.notifyFailed(fresh, result.error || 'unknown').catch(() => {});
}

async function loop() {
  running = true;
  queries.recordEvent({ level: 'info', type: 'worker_started' });
  telegram.notifySystem('worker started').catch(() => {});
  logger.info({ interval: config.worker.checkIntervalSec }, 'worker started');
  while (!stopFlag) {
    try {
      await runOneCycle();
    } catch (err) {
      logger.error({ err }, 'cycle wrapper error');
    }
    if (stopFlag) break;
    await sleep(config.worker.checkIntervalSec * 1000);
  }
  if (browserHandle) {
    try { await close(browserHandle.browser); } catch {}
    browserHandle = null;
  }
  running = false;
  queries.recordEvent({ level: 'info', type: 'worker_stopped' });
  logger.info('worker stopped');
}

function startWorker() {
  if (running) return;
  stopFlag = false;
  loop().catch((err) => logger.fatal({ err }, 'worker loop crashed'));
}

async function stopWorker() {
  stopFlag = true;
  while (running) await sleep(200);
}

module.exports = { startWorker, stopWorker };

if (require.main === module) {
  // Allow `node src/worker/index.js` for standalone debugging.
  const { migrate } = require('../db/migrate');
  migrate();
  startWorker();
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, async () => {
      await stopWorker();
      process.exit(0);
    });
  }
}
