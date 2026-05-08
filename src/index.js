'use strict';

const logger = require('./logger');
const config = require('./config');

async function main() {
  logger.info({ port: config.api.port, headless: config.worker.headless }, 'paris-prefecture-bot starting');

  // Subsequent commits wire these up:
  //   const { migrate } = require('./db/migrate');
  //   const { startApi } = require('./api');
  //   const { startWorker } = require('./worker');
  //   migrate();
  //   await startApi();
  //   await startWorker();

  logger.warn('skeleton build — DB / API / worker not wired yet (see commits 2-4)');
}

main().catch((err) => {
  logger.fatal({ err }, 'fatal startup error');
  process.exit(1);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    logger.info({ sig }, 'shutting down');
    process.exit(0);
  });
}
