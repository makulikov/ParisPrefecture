'use strict';

const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const config = require('../config');
const logger = require('../logger');

puppeteer.use(StealthPlugin());

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' +
           'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

async function launch() {
  const args = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-blink-features=AutomationControlled',
    '--window-size=1366,900',
  ];
  const opts = {
    headless: config.worker.headless ? 'new' : false,
    args,
    defaultViewport: { width: 1366, height: 900 },
  };
  if (config.worker.executablePath) opts.executablePath = config.worker.executablePath;

  const browser = await puppeteer.launch(opts);
  const page = (await browser.pages())[0] || (await browser.newPage());
  await page.setUserAgent(UA);
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8' });

  // Don't load images/fonts during polling — saves bandwidth and speeds things up.
  // CAPTCHA images are <img> too, so we whitelist captcha URLs.
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const type = req.resourceType();
    const url = req.url();
    if ((type === 'image' || type === 'font') && !/captcha/i.test(url)) {
      req.abort().catch(() => {});
    } else {
      req.continue().catch(() => {});
    }
  });

  page.setDefaultNavigationTimeout(45_000);
  page.setDefaultTimeout(15_000);

  logger.debug({ headless: config.worker.headless }, 'browser launched');
  return { browser, page };
}

async function close(browser) {
  if (!browser) return;
  try { await browser.close(); } catch (err) { logger.warn({ err }, 'browser close failed'); }
}

module.exports = { launch, close };
