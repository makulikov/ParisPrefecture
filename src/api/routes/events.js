'use strict';

const express = require('express');
const queries = require('../../db/queries');

const router = express.Router();

router.get('/', (req, res) => {
  const { level, request_id: requestId, type, limit } = req.query;
  const rows = queries.listEvents({
    level: level || undefined,
    requestId: requestId ? Number(requestId) : undefined,
    type: type || undefined,
    limit: limit ? Math.min(Number(limit), 1000) : undefined,
  });
  res.json({ events: rows });
});

module.exports = router;
