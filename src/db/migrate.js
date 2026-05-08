'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { getDb, closeDb } = require('./index');
const logger = require('../logger');

function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  const db = getDb();
  db.exec(sql);
  logger.info('schema applied');
}

if (require.main === module) {
  try {
    migrate();
  } finally {
    closeDb();
  }
}

module.exports = { migrate };
