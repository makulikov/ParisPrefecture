'use strict';

const config = require('../config');
const logger = require('../logger');

const API = (token) => `https://api.telegram.org/bot${token}`;

async function send(chatId, text) {
  const token = config.telegram.botToken;
  if (!token) return false;
  const id = chatId || config.telegram.defaultChatId;
  if (!id) return false;
  try {
    const fetch = (await import('node-fetch')).default;
    const res = await fetch(`${API(token)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: id,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      logger.warn({ status: res.status, body: body.slice(0, 200) }, 'telegram send failed');
      return false;
    }
    return true;
  } catch (err) {
    logger.warn({ err }, 'telegram send threw');
    return false;
  }
}

function escape(s) {
  return String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
}

async function notifyBooked(request, slot) {
  const text =
    `✅ <b>Заявка #${request.id} забукирована</b>\n` +
    `Слот: <b>${escape(slot.date || '?')} ${escape(slot.time)}</b>\n` +
    `URL: ${escape(request.prefectureUrl)}`;
  return send(request.telegramChatId, text);
}

async function notifyFailed(request, error) {
  const text =
    `❌ <b>Заявка #${request.id} провалилась</b>\n` +
    `Попыток: ${request.attempts}/${request.maxAttempts}\n` +
    `Ошибка: <code>${escape(error)}</code>\n` +
    `URL: ${escape(request.prefectureUrl)}`;
  return send(request.telegramChatId, text);
}

async function notifyManualNeeded(request) {
  const text =
    `⚠️ <b>Заявка #${request.id} ждёт ручного действия</b>\n` +
    `auto_submit выключен — бот заполнил форму, нужно нажать Suivant вручную.\n` +
    `URL: ${escape(request.prefectureUrl)}`;
  return send(request.telegramChatId, text);
}

async function notifySystem(text) {
  return send(null, `🤖 ${text}`);
}

module.exports = { send, notifyBooked, notifyFailed, notifyManualNeeded, notifySystem };
