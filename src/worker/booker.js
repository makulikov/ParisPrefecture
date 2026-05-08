'use strict';

const logger = require('../logger');
const queries = require('../db/queries');
const config = require('../config');
const { SITE_SELECTORS, FIELD_PATTERNS, classifyUrl } = require('./selectors');
const { injectHelpers } = require('./page-helpers');
const { solveCaptcha } = require('./captcha');
const { sleep, screenshot } = require('./utils');
const { waitForNavigation } = require('./pages');

/**
 * Book the given slot for the given request. Caller has already navigated
 * the page to the creneau page and parsed `slot` out of it. We re-find the
 * matching slot element by its text and proceed.
 */
async function bookSlot(page, request, slot) {
  try {
    await injectHelpers(page);

    // 1. click the slot
    const clicked = await page.evaluate((slotText) => {
      const time = /^\s*(\d{1,2})h(\d{2})\s*$/;
      const tags = ['label', 'button', 'div', 'span', 'a'];
      const target = slotText.replace(':', 'h');
      for (const tag of tags) {
        for (const el of document.querySelectorAll(tag)) {
          const t = (el.textContent || '').trim();
          if (!time.test(t)) continue;
          if (t.replace(':', 'h').includes(target.replace(/^0/, '')) ||
              t.replace(':', 'h') === target) {
            if (window.__pab.isVisible(el)) {
              window.__pab.humanClick(el);
              return true;
            }
          }
        }
      }
      return false;
    }, slot.time);

    if (!clicked) {
      await screenshot(page, `book-${request.id}-slot-not-found`);
      return { ok: false, error: 'slot_element_not_found' };
    }

    await sleep(800);

    // 2. click Suivant after slot selection
    if (!(await clickNext(page, 'after-slot'))) {
      return { ok: false, error: 'next_after_slot_not_found' };
    }
    await waitForNavigation(page);

    // 3. expect formulaire page; fill and submit
    await injectHelpers(page);
    const where = classifyUrl(page.url());
    if (where !== 'formulaire') {
      await screenshot(page, `book-${request.id}-not-on-form`);
      return { ok: false, error: `expected_formulaire_got_${where}` };
    }

    const filled = await fillForm(page, request.profile);
    queries.recordEvent({
      level: 'info',
      type: 'form_filled',
      requestId: request.id,
      payload: { fieldsFilled: filled.fieldsFilled, missing: filled.missing },
    });

    // 4. handle CAPTCHA on the form (some prefectures gate the final submit)
    const formCaptcha = await page.$(SITE_SELECTORS.captchaInput);
    if (formCaptcha) {
      const passed = await solveAndSubmitCaptcha(page, request);
      if (!passed) return { ok: false, error: 'form_captcha_failed' };
    }

    if (!request.autoSubmit) {
      queries.recordEvent({
        level: 'warn',
        type: 'awaiting_manual_submit',
        requestId: request.id,
        message: 'auto_submit=false — form filled, last click is yours',
      });
      return { ok: false, error: 'awaiting_manual_submit' };
    }

    // 5. final Suivant / Valider
    if (!(await clickNext(page, 'final-submit'))) {
      return { ok: false, error: 'final_submit_not_found' };
    }
    await waitForNavigation(page);

    // 6. confirm
    await injectHelpers(page);
    const finalWhere = classifyUrl(page.url());
    const successText = await page.evaluate(
      (texts) => window.__pab.hasTextAnywhere(texts),
      SITE_SELECTORS.successTexts,
    );
    if (finalWhere === 'confirmation' || successText) {
      return { ok: true };
    }

    await screenshot(page, `book-${request.id}-no-confirmation`);
    return { ok: false, error: `expected_confirmation_got_${finalWhere}` };
  } catch (err) {
    logger.error({ err, requestId: request.id }, 'booking exception');
    await screenshot(page, `book-${request.id}-exception`);
    return { ok: false, error: err.message };
  }
}

async function clickNext(page, label) {
  const ok = await page.evaluate((entries) => {
    const el = window.__pab.resolveAny(entries);
    if (!el || el.disabled) return false;
    window.__pab.humanClick(el);
    return true;
  }, SITE_SELECTORS.nextButton);
  if (!ok) logger.warn({ label }, 'next button not clickable');
  return ok;
}

async function fillForm(page, profile) {
  return page.evaluate((profile, fieldPatterns) => {
    const filled = [];
    const missing = [];
    const inputs = document.querySelectorAll(
      'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio]), textarea, select'
    );
    const setValue = (el, value) => {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype
                  : el.tagName === 'SELECT'   ? HTMLSelectElement.prototype
                  : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, value);
      el.dispatchEvent(new Event('input',  { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    for (const el of inputs) {
      if (!window.__pab.isVisible(el) || el.value) continue;
      const idText = (
        (el.name || '') + ' ' + (el.id || '') + ' ' +
        (el.placeholder || '') + ' ' +
        (el.getAttribute('aria-label') || '') + ' ' +
        (document.querySelector(`label[for="${el.id}"]`)?.textContent || '')
      ).toLowerCase();
      let matched = null;
      for (const fp of fieldPatterns) {
        const v = profile[fp.field];
        if (!v) continue;
        if (fp.patterns.some((p) => idText.includes(p))) { matched = { v, field: fp.field }; break; }
      }
      if (matched) {
        setValue(el, matched.v);
        filled.push(matched.field);
      } else if (idText.trim()) {
        missing.push(idText.trim().slice(0, 60));
      }
    }
    // Custom selectors override
    if (profile.custom) {
      for (const [sel, val] of Object.entries(profile.custom)) {
        try {
          const el = document.querySelector(sel);
          if (el && window.__pab.isVisible(el)) {
            setValue(el, val);
            filled.push(`custom:${sel}`);
          }
        } catch { /* invalid selector — ignore */ }
      }
    }
    return { fieldsFilled: filled, missing: missing.slice(0, 10) };
  }, profile, FIELD_PATTERNS);
}

async function solveAndSubmitCaptcha(page, request) {
  for (let attempt = 1; attempt <= config.worker.maxCaptchaAttempts; attempt++) {
    const text = await solveCaptcha(page);
    if (!text) {
      queries.recordEvent({
        level: 'warn',
        type: 'captcha_solver_returned_null',
        requestId: request.id,
        message: `attempt ${attempt}/${config.worker.maxCaptchaAttempts}`,
      });
      continue;
    }
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (el) el.value = '';
    }, SITE_SELECTORS.captchaInput);
    await page.type(SITE_SELECTORS.captchaInput, text, { delay: 60 });
    queries.recordEvent({
      level: 'info',
      type: 'captcha_submitted',
      requestId: request.id,
      payload: { attempt, length: text.length },
    });
    return true;
  }
  queries.recordEvent({
    level: 'error',
    type: 'captcha_exhausted',
    requestId: request.id,
    message: `failed after ${config.worker.maxCaptchaAttempts} attempts`,
  });
  return false;
}

module.exports = { bookSlot };
