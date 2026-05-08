'use strict';

const express = require('express');
const queries = require('../../db/queries');
const { createRequestSchema, updateRequestSchema } = require('../schemas');

const router = express.Router();

router.get('/', (req, res) => {
  const { status, limit, offset } = req.query;
  const rows = queries.listRequests({
    status: status || undefined,
    limit: limit ? Number(limit) : undefined,
    offset: offset ? Number(offset) : undefined,
  });
  res.json({ requests: rows });
});

router.post('/', (req, res, next) => {
  try {
    const data = createRequestSchema.parse(req.body);
    const created = queries.createRequest(data);
    queries.recordEvent({
      level: 'info',
      type: 'request_created',
      requestId: created.id,
      message: `request ${created.id} created for ${created.prefectureUrl}`,
    });
    res.status(201).json({ request: created });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', (req, res) => {
  const row = queries.getRequest(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'not_found' });
  res.json({ request: row });
});

router.patch('/:id', (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!queries.getRequest(id)) return res.status(404).json({ error: 'not_found' });
    const data = updateRequestSchema.parse(req.body);
    const updated = queries.updateRequest(id, data);
    res.json({ request: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = queries.getRequest(id);
  if (!existing) return res.status(404).json({ error: 'not_found' });
  const updated = queries.cancelRequest(id);
  queries.recordEvent({
    level: 'info',
    type: 'request_cancelled',
    requestId: id,
    message: `request ${id} cancelled`,
  });
  res.json({ request: updated });
});

module.exports = router;
