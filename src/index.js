'use strict';

const logger = require('./logger');
const config = require('./config');
const { migrate } = require('./db/migrate');
const { closeDb } = require('./db');
const { startApi } = require('./api');
const { startWorker, stopWorker } = require('./worker');
const retention = require('./db/retention');

async function main() {
  logger.info({
    port: config.api.port,
    headless: config.worker.headless,
    db: config.db.path,
  }, 'paris-prefecture-bot starting');

  migrate();
  retention.start();

  const server = await startApi();
  startWorker();

  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, async () => {
      logger.info({ sig }, 'shutting down');
      retention.stop();
      await stopWorker();
      server.close(() => {
        closeDb();
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 8000).unref();
    });
  }
}

main().catch((err) => {
  logger.fatal({ err }, 'fatal startup error');
  process.exit(1);
});
