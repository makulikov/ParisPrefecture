'use strict';

const queries = require('./queries');
const logger = require('../logger');

const HOUR_MS = 60 * 60 * 1000;

function runOnce() {
  try {
    const snaps = queries.pruneOldSnapshots();
    const events = queries.pruneOldEvents();
    if (snaps || events) {
      logger.info({ snaps, events }, 'retention sweep');
    }
  } catch (err) {
    logger.error({ err }, 'retention sweep failed');
  }
}

let timer;

function start() {
  runOnce();
  timer = setInterval(runOnce, HOUR_MS);
  timer.unref?.();
}

function stop() {
  if (timer) clearInterval(timer);
  timer = undefined;
}

module.exports = { start, stop, runOnce };
