'use strict';

const logger = require('../logger');
const queries = require('../db/queries');
const { SITE_SELECTORS, classifyUrl } = require('./selectors');
const { injectHelpers } = require('./page-helpers');
const { solveCaptcha } = require('./captcha');
const { sleep, screenshot } = require('./utils');
const config = require('../config');

/**
 * Navigate from `prefectureUrl` (the home demarche page) through CGU into
 * the creneau page, and return the list of visible slots.
 *
 *  → Returns: { slots: [{ date, time, text }, ...], reachedPage: 'creneau' | … }
 *
 * Does not click any slot. The booker is responsible for that. Snapshots and
 * events are written to the DB.
 */
async function collectSlots(page, prefectureUrl) {
  const startedAt = Date.now();
  await page.goto(prefectureUrl, { waitUntil: 'domcontentloaded' });
  await injectHelpers(page);

  // The site's SPA may push new history entries; we re-classify after each step.
  for (let step = 0; step < 6; step++) {
    await sleep(800);
    await injectHelpers(page);
    const url = page.url();
    const where = classifyUrl(url);
    logger.debug({ step, url, where }, 'page step');

    if (where === 'home') {
      const clicked = await clickStartButton(page);
      if (!clicked) {
        logger.warn({ url }, 'home: start button not found');
        break;
      }
      await waitForNavigation(page);
      continue;
    }

    if (where === 'cgu') {
      const ok = await passCguPage(page, prefectureUrl);
      if (!ok) {
        logger.info({ url }, 'cgu: cannot pass without captcha solver — aborting cycle');
        return {
          reachedPage: 'cgu',
          slots: [],
          durationMs: Date.now() - startedAt,
          aborted: 'captcha',
        };
      }
      continue;
    }

    if (where === 'creneau') {
      const slots = await page.evaluate(() => window.__pab.scanSlots());
      logger.info({ count: slots.length, url }, 'creneau: scanned slots');
      return {
        reachedPage: 'creneau',
        slots,
        durationMs: Date.now() - startedAt,
      };
    }

    if (where === 'formulaire' || where === 'confirmation') {
      // Shouldn't land here from a fresh polling pass. Bail out.
      logger.warn({ url, where }, 'unexpected page during polling');
      return { reachedPage: where, slots: [], durationMs: Date.now() - startedAt };
    }

    // unknown — try clicking the first Suivant if present, else give up
    const clicked = await page.evaluate((entries) => {
      const el = window.__pab.resolveAny(entries);
      if (el) { el.click(); return true; }
      return false;
    }, SITE_SELECTORS.nextButton);
    if (!clicked) break;
    await waitForNavigation(page);
  }

  await screenshot(page, 'collect-slots-stuck');
  return { reachedPage: classifyUrl(page.url()), slots: [], durationMs: Date.now() - startedAt };
}

async function clickStartButton(page) {
  return page.evaluate((entries) => {
    const el = window.__pab.resolveAny(entries);
    if (el) { window.__pab.humanClick(el); return true; }
    return false;
  }, SITE_SELECTORS.startButton);
}

async function passCguPage(page, prefectureUrl) {
  // CGU page typically requires solving a CAPTCHA before we can proceed.
  const hasCaptcha = await page.evaluate((sel) => !!document.querySelector(sel), SITE_SELECTORS.captchaInput);
  if (hasCaptcha) {
    queries.recordEvent({
      level: 'warn',
      type: 'captcha_required',
      message: `captcha gate on ${prefectureUrl}`,
    });
    const text = await solveCaptcha(page);
    if (!text) return false;
    await page.type(SITE_SELECTORS.captchaInput, text, { delay: 60 });
  }

  // Click Suivant.
  const clicked = await page.evaluate((entries) => {
    const el = window.__pab.resolveAny(entries);
    if (!el || el.disabled) return false;
    window.__pab.humanClick(el);
    return true;
  }, SITE_SELECTORS.nextButton);

  if (!clicked) {
    logger.warn('cgu: Suivant not clickable');
    return false;
  }
  await waitForNavigation(page);

  // If the URL didn't advance past /cgu, the captcha was wrong.
  const url = page.url();
  if (classifyUrl(url) === 'cgu') {
    queries.recordEvent({
      level: 'error',
      type: 'captcha_rejected',
      message: 'still on cgu after submitting captcha',
    });
    return false;
  }
  return true;
}

async function waitForNavigation(page) {
  try {
    await page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 12_000 });
  } catch {
    // SPA route changes don't always trigger waitForNavigation; fall back to a delay.
    await sleep(1500);
  }
}

module.exports = { collectSlots, waitForNavigation };
