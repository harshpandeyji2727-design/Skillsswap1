'use strict';

const os = require('os');
const path = require('path');
const { createApiHandler } = require('../lib/apiHandler');

const TMP_DB_PATH = path.join(os.tmpdir(), 'skillswap-vercel-db.json');
const apiHandler = createApiHandler(TMP_DB_PATH);

module.exports = async (req, res) => {
  try {
    const handled = await apiHandler(req, res);
    if (!handled) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: false, error: 'Not found' }));
    }
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, error: 'Server error' }));
  }
};
