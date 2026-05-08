'use strict';

const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function randomDelay(min = 300, max = 800) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

async function screenshot(page, label) {
  ensureDir(config.worker.screenshotDir);
  const file = path.join(
    config.worker.screenshotDir,
    `${new Date().toISOString().replace(/[:.]/g, '-')}-${label}.png`,
  );
  try {
    await page.screenshot({ path: file, fullPage: true });
    return file;
  } catch {
    return null;
  }
}

function parseTimeText(text) {
  if (!text) return null;
  // 08h50, 13h45, 9h05
  let m = text.match(/(\d{1,2})h(\d{2})/);
  if (!m) m = text.match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return { hours: Number(m[1]), minutes: Number(m[2]) };
}

function parseHHMM(s) {
  return parseTimeText(s);
}

function isWithinTimeFilter(timeText, timeSlots) {
  if (!timeSlots || timeSlots.length === 0) return true;
  const t = parseTimeText(timeText);
  if (!t) return false;
  const min = t.hours * 60 + t.minutes;
  return timeSlots.some((ts) => {
    const f = parseHHMM(ts.from);
    const to = parseHHMM(ts.to);
    if (!f || !to) return false;
    return min >= f.hours * 60 + f.minutes && min <= to.hours * 60 + to.minutes;
  });
}

function isWithinDateFilter(dateStr, filters) {
  if (!dateStr) return true;
  if (filters.dateFrom && dateStr < filters.dateFrom) return false;
  if (filters.dateTo && dateStr > filters.dateTo) return false;
  if (filters.days && filters.days.length) {
    const day = new Date(dateStr + 'T00:00:00').getDay();
    if (!filters.days.includes(day)) return false;
  }
  return true;
}

function slotMatches(slot, filters) {
  if (!filters || Object.keys(filters).length === 0) return true;
  if (!isWithinTimeFilter(slot.time, filters.timeSlots)) return false;
  if (!isWithinDateFilter(slot.date, filters)) return false;
  return true;
}

module.exports = {
  sleep,
  randomDelay,
  ensureDir,
  screenshot,
  parseTimeText,
  isWithinTimeFilter,
  isWithinDateFilter,
  slotMatches,
};
