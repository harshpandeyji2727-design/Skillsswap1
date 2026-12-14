'use strict';

const fs = require('fs');
const path = require('path');
const engine = require('./engine');

function isValidStateShape(candidate) {
  return (
    candidate &&
    typeof candidate === 'object' &&
    Array.isArray(candidate.members) &&
    candidate.members.length > 0 &&
    Array.isArray(candidate.offers) &&
    Array.isArray(candidate.sessions) &&
    Array.isArray(candidate.ledger) &&
    typeof candidate.nextBookingSeq === 'number' &&
    typeof candidate.nextTxSeq === 'number'
  );
}

function createStore(storageFilePath) {
  let memoryCache = null;

  function ensureDir() {
    const dir = path.dirname(storageFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  function load() {
    if (memoryCache && isValidStateShape(memoryCache)) {
      return memoryCache;
    }
    try {
      if (fs.existsSync(storageFilePath)) {
        const raw = fs.readFileSync(storageFilePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (isValidStateShape(parsed)) {
          memoryCache = parsed;
          return memoryCache;
        }
      }
    } catch (_) {
      // Fallback to fresh initial state if file cannot be read
    }
    memoryCache = engine.getInitialState(Date.now());
    save(memoryCache);
    return memoryCache;
  }

  function save(nextState) {
    memoryCache = nextState;
    try {
      ensureDir();
      fs.writeFileSync(storageFilePath, JSON.stringify(nextState, null, 2), 'utf8');
    } catch (_) {
      // Read-only filesystems keep in-memory cache
    }
    return memoryCache;
  }

  return { load, save };
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') {
      resolve(req.body);
      return;
    }
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 2 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!data.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(data));
      } catch (_) {
        reject(new Error('Invalid JSON request body'));
      }
    });
    req.on('error', reject);
  });
}

function createApiHandler(storageFilePath) {
  const store = createStore(storageFilePath);

  return async function handleApiRequest(req, res) {
    const urlObj = new URL(req.url, 'http://localhost');
    const pathname = urlObj.pathname.replace(/\/+$/, '') || '/';
    const method = (req.method || 'GET').toUpperCase();

    if (method === 'OPTIONS') {
      res.statusCode = 204;
      res.setHeader('Allow', 'GET, POST, OPTIONS');
      res.end();
      return true;
    }

    if (!pathname.startsWith('/api')) {
      return false;
    }

    if (method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, {
        ok: true,
        service: 'skillswap-api',
        serverTime: new Date().toISOString()
      });
      return true;
    }

    if (method === 'GET' && pathname === '/api/state') {
      const state = store.load();
      sendJson(res, 200, {
        ok: true,
        state,
        serverTime: new Date().toISOString()
      });
      return true;
    }

    let body = {};
    if (method === 'POST') {
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message });
        return true;
      }
    }

    const baseState = isValidStateShape(body.clientState)
      ? body.clientState
      : store.load();
    const nowMs = Date.now();

    if (method === 'POST' && pathname === '/api/sync') {
      if (!isValidStateShape(body.state)) {
        sendJson(res, 400, { ok: false, error: 'Invalid state payload for sync.' });
        return true;
      }
      const saved = store.save(body.state);
      sendJson(res, 200, {
        ok: true,
        state: saved,
        serverTime: new Date(nowMs).toISOString()
      });
      return true;
    }

    if (method === 'POST' && pathname === '/api/reset') {
      const fresh = engine.getInitialState(nowMs);
      store.save(fresh);
      sendJson(res, 200, {
        ok: true,
        state: fresh,
        message: 'Demo data restored to initial state.',
        serverTime: new Date(nowMs).toISOString()
      });
      return true;
    }

    if (method === 'POST' && pathname === '/api/member') {
      const member = engine.getMemberById(baseState, body.memberId);
      if (!member) {
        sendJson(res, 404, { ok: false, error: 'Member not found.' });
        return true;
      }
      const nextState = { ...baseState, activeMemberId: member.id };
      store.save(nextState);
      sendJson(res, 200, { ok: true, state: nextState });
      return true;
    }

    if (method === 'POST' && pathname === '/api/offers') {
      const result = engine.createOffer(baseState, body, nowMs);
      if (!result.ok) {
        sendJson(res, 400, result);
        return true;
      }
      store.save(result.state);
      sendJson(res, 201, { ...result, serverTime: new Date(nowMs).toISOString() });
      return true;
    }

    if (method === 'POST' && pathname === '/api/bookings') {
      const result = engine.bookSession(baseState, body, nowMs);
      if (!result.ok) {
        sendJson(res, 400, result);
        return true;
      }
      store.save(result.state);
      sendJson(res, 201, { ...result, serverTime: new Date(nowMs).toISOString() });
      return true;
    }

    const cancelMatch = pathname.match(/^\/api\/bookings\/([^/]+)\/cancel$/);
    if (method === 'POST' && cancelMatch) {
      const sessionId = decodeURIComponent(cancelMatch[1]);
      const result = engine.cancelSession(
        baseState,
        { memberId: body.memberId, sessionId },
        nowMs
      );
      if (!result.ok) {
        sendJson(res, 400, result);
        return true;
      }
      store.save(result.state);
      sendJson(res, 200, { ...result, serverTime: new Date(nowMs).toISOString() });
      return true;
    }

    const completeMatch = pathname.match(/^\/api\/bookings\/([^/]+)\/complete$/);
    if (method === 'POST' && completeMatch) {
      const sessionId = decodeURIComponent(completeMatch[1]);
      const result = engine.completeSession(
        baseState,
        { mentorId: body.mentorId, sessionId },
        nowMs
      );
      if (!result.ok) {
        sendJson(res, 400, result);
        return true;
      }
      store.save(result.state);
      sendJson(res, 200, { ...result, serverTime: new Date(nowMs).toISOString() });
      return true;
    }

    const reviewMatch = pathname.match(/^\/api\/bookings\/([^/]+)\/review$/);
    if (method === 'POST' && reviewMatch) {
      const sessionId = decodeURIComponent(reviewMatch[1]);
      const result = engine.rateSession(
        baseState,
        {
          learnerId: body.learnerId,
          sessionId,
          rating: body.rating,
          reviewText: body.reviewText
        },
        nowMs
      );
      if (!result.ok) {
        sendJson(res, 400, result);
        return true;
      }
      store.save(result.state);
      sendJson(res, 200, { ...result, serverTime: new Date(nowMs).toISOString() });
      return true;
    }

    sendJson(res, 404, { ok: false, error: `Unknown API route: ${method} ${pathname}` });
    return true;
  };
}

module.exports = {
  createApiHandler,
  isValidStateShape
};
