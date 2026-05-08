'use strict';

const express = require('express');
const queries = require('../../db/queries');

const router = express.Router();

router.get('/', (req, res) => {
  res.json({ counts: queries.counts() });
});

module.exports = router;
