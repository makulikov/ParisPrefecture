'use strict';

const config = require('../config');
const logger = require('../logger');
const { SITE_SELECTORS } = require('./selectors');

const ENDPOINT = 'https://api.openai.com/v1/chat/completions';

const PROMPT = 'This image is a CAPTCHA. Read the characters shown and ' +
               'reply with ONLY the characters, no spaces, no quotes, no ' +
               'explanation. If you cannot read it confidently, reply with ' +
               'an empty string.';

/**
 * Find the captcha image on the page and ask GPT-4o Vision to read it.
 * Returns the recognized text, or null if recognition failed.
 */
async function solveCaptcha(page) {
  if (!config.openai.apiKey) {
    logger.warn('OPENAI_API_KEY not set — cannot solve captcha');
    return null;
  }

  const imgHandle = await page.$(SITE_SELECTORS.captchaImage);
  if (!imgHandle) {
    logger.warn('captcha image not found on page');
    return null;
  }

  // Screenshot the image bbox directly. Puppeteer returns a Buffer.
  const buf = await imgHandle.screenshot({ type: 'png' });
  const base64 = buf.toString('base64');

  // node-fetch is ESM in v3 — load via dynamic import.
  const fetch = (await import('node-fetch')).default;
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.openai.apiKey}`,
    },
    body: JSON.stringify({
      model: config.openai.model,
      max_tokens: 20,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: PROMPT },
          { type: 'image_url', image_url: { url: `data:image/png;base64,${base64}` } },
        ],
      }],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    logger.error({ status: res.status, body: text.slice(0, 200) }, 'openai captcha request failed');
    return null;
  }

  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content;
  if (!raw) {
    logger.warn({ data }, 'openai returned no content');
    return null;
  }

  // Cleanup: remove whitespace, surrounding quotes, periods. Keep alphanumerics.
  const cleaned = String(raw).replace(/[^A-Za-z0-9]/g, '');
  if (!cleaned) {
    logger.warn({ raw }, 'openai returned non-alphanumeric content');
    return null;
  }
  logger.debug({ length: cleaned.length }, 'captcha solved');
  return cleaned;
}

module.exports = { solveCaptcha };
