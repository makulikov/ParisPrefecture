'use strict';

// Stub. Real booking flow lands in commit 4 — clicks slot, fills form
// from request.profile, submits if request.autoSubmit.

const logger = require('../logger');

async function bookSlot(/* page, request, slot */) {
  logger.warn('booker not implemented (commit 3 stub) — match recorded but no booking attempted');
  return { ok: false, error: 'booker_not_implemented' };
}

module.exports = { bookSlot };
