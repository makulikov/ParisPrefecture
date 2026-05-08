'use strict';

const express = require('express');
const queries = require('../../db/queries');

const router = express.Router();

router.get('/', (req, res) => {
  const { url, since, limit } = req.query;
  const rows = queries.listSnapshots({
    url: url || undefined,
    since: since || undefined,
    limit: limit ? Math.min(Number(limit), 1000) : undefined,
  });
  res.json({ snapshots: rows });
});

module.exports = router;
