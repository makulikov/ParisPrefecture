'use strict';

require('dotenv').config();

const path = require('path');

function int(name, def) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return def;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) throw new Error(`env ${name} must be an integer, got: ${raw}`);
  return n;
}

function bool(name, def) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return def;
  return raw === 'true' || raw === '1' || raw === 'yes';
}

function str(name, def) {
  const raw = process.env[name];
  return raw === undefined || raw === '' ? def : raw;
}

const root = path.resolve(__dirname, '..');

const config = {
  root,
  worker: {
    checkIntervalSec: int('CHECK_INTERVAL', 30),
    headless: bool('HEADLESS', true),
    executablePath: str('PUPPETEER_EXECUTABLE_PATH', undefined),
    maxBookingAttempts: int('MAX_BOOKING_ATTEMPTS', 5),
    maxCaptchaAttempts: int('MAX_CAPTCHA_ATTEMPTS', 5),
    screenshotDir: path.resolve(root, str('SCREENSHOT_DIR', './screenshots')),
  },
  openai: {
    apiKey: str('OPENAI_API_KEY', ''),
    model: str('OPENAI_MODEL', 'gpt-4o'),
  },
  api: {
    port: int('API_PORT', 3000),
    host: str('API_HOST', '0.0.0.0'),
    apiKey: str('API_KEY', ''),
  },
  db: {
    path: path.resolve(root, str('DB_PATH', './data/prefecture.db')),
    slotHistoryDays: int('SLOT_HISTORY_DAYS', 7),
    eventHistoryDays: int('EVENT_HISTORY_DAYS', 30),
  },
  telegram: {
    botToken: str('TELEGRAM_BOT_TOKEN', ''),
    defaultChatId: str('TELEGRAM_DEFAULT_CHAT_ID', ''),
  },
  logLevel: str('LOG_LEVEL', 'info'),
};

module.exports = config;
