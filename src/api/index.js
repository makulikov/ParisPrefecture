'use strict';

const path = require('node:path');
const express = require('express');
const config = require('../config');
const logger = require('../logger');
const { requireApiKey, logRequest, errorHandler } = require('./middleware');

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));
  app.use(logRequest);

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, version: require('../../package.json').version });
  });

  app.use('/api', requireApiKey);
  app.use('/api/requests', require('./routes/requests'));
  app.use('/api/slots',    require('./routes/slots'));
  app.use('/api/events',   require('./routes/events'));
  app.use('/api/stats',    require('./routes/stats'));

  app.use(express.static(path.join(__dirname, '..', '..', 'public')));

  app.use(errorHandler);
  return app;
}

function startApi() {
  return new Promise((resolve) => {
    const app = createApp();
    const server = app.listen(config.api.port, config.api.host, () => {
      logger.info({ port: config.api.port, host: config.api.host }, 'api listening');
      resolve(server);
    });
  });
}

if (require.main === module) {
  startApi();
}

module.exports = { createApp, startApi };
