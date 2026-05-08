'use strict';

const config = require('../config');
const logger = require('../logger');

function requireApiKey(req, res, next) {
  if (!config.api.apiKey) return next();   // disabled when empty
  const provided = req.get('X-Api-Key');
  if (provided && provided === config.api.apiKey) return next();
  res.status(401).json({ error: 'unauthorized' });
}

function logRequest(req, res, next) {
  const t0 = Date.now();
  res.on('finish', () => {
    logger.debug({
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      ms: Date.now() - t0,
    }, 'http');
  });
  next();
}

function errorHandler(err, req, res, _next) {
  if (err?.name === 'ZodError') {
    return res.status(400).json({ error: 'validation_error', issues: err.issues });
  }
  logger.error({ err, url: req.originalUrl }, 'unhandled api error');
  res.status(500).json({ error: 'internal_error' });
}

module.exports = { requireApiKey, logRequest, errorHandler };
