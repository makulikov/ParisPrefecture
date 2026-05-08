'use strict';

// Stub. Real implementation lands in commit 4 (OpenAI Vision). For now,
// solveCaptcha returns null so that pages.js logs an event and skips.

const logger = require('../logger');

async function solveCaptcha(/* page */) {
  logger.warn('captcha solver not implemented (commit 3 stub) — skipping');
  return null;
}

module.exports = { solveCaptcha };
