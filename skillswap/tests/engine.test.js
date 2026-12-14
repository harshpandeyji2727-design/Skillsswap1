'use strict';

const assert = require('assert');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { EventEmitter } = require('events');
const engine = require('../lib/engine');
const { createApiHandler } = require('../lib/apiHandler');

function testEngineRules() {
  const now = Date.UTC(2026, 11, 14, 10, 0, 0); // Fixed reference timestamp
  let state = engine.getInitialState(now);

  // 1. Seed checks
  assert(state.offers.length >= 12, 'Marketplace must have at least 12 offers');
  assert(engine.verifyAllBalances(state), 'All initial balances must reconcile');
  assert.strictEqual(engine.getMemberBalance(state, 'm-aarav'), 10);

  // 2. Book a 3-credit session with 10 credits -> balance becomes 7
  const resBook1 = engine.bookSession(
    state,
    { learnerId: 'm-aarav', offerId: 'off-4', slotId: 'slot-403' }, // +330m (5.5h ahead), cost 3
    now
  );
  assert.strictEqual(resBook1.ok, true, 'Booking 3-credit future slot should succeed');
  assert.match(resBook1.session.id, /^BK-\d+$/);
  state = resBook1.state;
  assert.strictEqual(engine.getMemberBalance(state, 'm-aarav'), 7);

  // 3. Book two sessions at overlapping times -> second booking blocked
  // off-10 slot-1002 is at +345m (60m), overlaps off-4 slot-403 (+330m, 60m)
  const resOverlap = engine.bookSession(
    state,
    { learnerId: 'm-aarav', offerId: 'off-10', slotId: 'slot-1002' },
    now
  );
  assert.strictEqual(resOverlap.ok, false, 'Overlapping booking must be blocked');
  assert.match(resOverlap.error, /conflict/i);

  // 4. Book a 5-credit session with 4 credits -> blocked
  // Book another 3-credit session (off-8 slot-803 at +2160m) -> balance 7 -> 4
  const resBook2 = engine.bookSession(
    state,
    { learnerId: 'm-aarav', offerId: 'off-8', slotId: 'slot-803' },
    now
  );
  assert.strictEqual(resBook2.ok, true);
  state = resBook2.state;
  assert.strictEqual(engine.getMemberBalance(state, 'm-aarav'), 4);

  const resTooExpensive = engine.bookSession(
    state,
    { learnerId: 'm-aarav', offerId: 'off-12', slotId: 'slot-1201' }, // cost 5
    now
  );
  assert.strictEqual(resTooExpensive.ok, false);
  assert.match(resTooExpensive.error, /not enough credits/i);

  // 5. Book your own offer -> blocked
  const resOwn = engine.bookSession(
    state,
    { learnerId: 'm-aarav', offerId: 'off-2', slotId: 'slot-201' },
    now
  );
  assert.strictEqual(resOwn.ok, false);
  assert.match(resOwn.error, /own skill offer/i);

  // 6. Book a slot already taken -> blocked
  const resTaken = engine.bookSession(
    state,
    { learnerId: 'm-priya', offerId: 'off-1', slotId: 'slot-102' }, // Booked by Kabir
    now
  );
  assert.strictEqual(resTaken.ok, false);
  assert.match(resTaken.error, /already taken/i);

  // 7. Book a slot in the past -> blocked
  const resPast = engine.bookSession(
    state,
    { learnerId: 'm-kabir', offerId: 'off-4', slotId: 'slot-401' }, // -120m
    now
  );
  assert.strictEqual(resPast.ok, false);
  assert.match(resPast.error, /past/i);

  // 8. Hold 3 active bookings and try a 4th -> blocked
  // Aarav currently has 2 active bookings and 4 credits. Book a 1-credit session -> 3 active, 3 credits.
  const resBook3 = engine.bookSession(
    state,
    { learnerId: 'm-aarav', offerId: 'off-9', slotId: 'slot-901' },
    now
  );
  assert.strictEqual(resBook3.ok, true);
  state = resBook3.state;
  assert.strictEqual(engine.getActiveLearnerBookings(state, 'm-aarav').length, 3);

  const resFourth = engine.bookSession(
    state,
    { learnerId: 'm-aarav', offerId: 'off-15', slotId: 'slot-1501' }, // cost 1
    now
  );
  assert.strictEqual(resFourth.ok, false);
  assert.match(resFourth.error, /limit reached/i);

  // 9. Cancel 5.5 hours before start (cost 3) -> full refund of 3 credits, slot reopens
  const resCancelFull = engine.cancelSession(
    state,
    { memberId: 'm-aarav', sessionId: resBook1.session.id },
    now
  );
  assert.strictEqual(resCancelFull.ok, true);
  assert.strictEqual(resCancelFull.refundAmount, 3);
  state = resCancelFull.state;
  assert.strictEqual(engine.getMemberBalance(state, 'm-aarav'), 6);
  const reopenedSlot = state.offers
    .find((o) => o.id === 'off-4')
    .slots.find((s) => s.id === 'slot-403');
  assert.strictEqual(reopenedSlot.bookedBySessionId, null, 'Cancelled slot must reopen');

  // 10. Cancel 1 hour 10 min before start (cost 3) -> 50% rounded down = 1 credit
  const resBookLate = engine.bookSession(
    state,
    { learnerId: 'm-aarav', offerId: 'off-4', slotId: 'slot-402' }, // +70m, cost 3
    now
  );
  assert.strictEqual(resBookLate.ok, true);
  state = resBookLate.state;
  assert.strictEqual(engine.getMemberBalance(state, 'm-aarav'), 3);

  const resCancelHalf = engine.cancelSession(
    state,
    { memberId: 'm-aarav', sessionId: resBookLate.session.id },
    now
  );
  assert.strictEqual(resCancelHalf.ok, true);
  assert.strictEqual(resCancelHalf.refundAmount, 1, '50% of 3 rounded down must be 1');
  state = resCancelHalf.state;
  assert.strictEqual(engine.getMemberBalance(state, 'm-aarav'), 4);

  // 11. Mentor marks Cancelled session as Completed -> blocked
  const resCompleteCancelled = engine.completeSession(
    state,
    { mentorId: 'm-priya', sessionId: resBookLate.session.id },
    now + 120 * 60000
  );
  assert.strictEqual(resCompleteCancelled.ok, false);
  assert.match(resCompleteCancelled.error, /cancelled/i);

  // 12. Mentor marks Booked session Completed BEFORE start time -> blocked
  const resCompleteEarly = engine.completeSession(
    state,
    { mentorId: 'm-aarav', sessionId: 'BK-1002' }, // +180m in future
    now
  );
  assert.strictEqual(resCompleteEarly.ok, false);
  assert.match(resCompleteEarly.error, /after its scheduled start time/i);

  // 13. Mentor marks Booked session Completed AFTER start time -> mentor wallet increases
  const aaravBalBefore = engine.getMemberBalance(state, 'm-aarav');
  const resCompleteAfter = engine.completeSession(
    state,
    { mentorId: 'm-aarav', sessionId: 'BK-1001' }, // -35m already started, cost 3
    now
  );
  assert.strictEqual(resCompleteAfter.ok, true);
  state = resCompleteAfter.state;
  assert.strictEqual(engine.getMemberBalance(state, 'm-aarav'), aaravBalBefore + 3);

  // 14. Try to cancel a Completed session -> blocked
  const resCancelCompleted = engine.cancelSession(
    state,
    { memberId: 'm-rohan', sessionId: 'BK-1001' },
    now
  );
  assert.strictEqual(resCancelCompleted.ok, false);
  assert.match(resCancelCompleted.error, /completed/i);

  // 15. Rate a completed session once -> updates average; rate twice -> blocked
  const beforeRatingStats = engine.getOfferRatingStats(
    state,
    state.offers.find((o) => o.id === 'off-1')
  );
  const resRate1 = engine.rateSession(
    state,
    { learnerId: 'm-rohan', sessionId: 'BK-1001', rating: 2, reviewText: 'Helpful!' },
    now
  );
  assert.strictEqual(resRate1.ok, true);
  state = resRate1.state;
  const afterRatingStats = engine.getOfferRatingStats(
    state,
    state.offers.find((o) => o.id === 'off-1')
  );
  assert.strictEqual(afterRatingStats.count, beforeRatingStats.count + 1);
  assert.notStrictEqual(afterRatingStats.average, beforeRatingStats.average);

  const resRate2 = engine.rateSession(
    state,
    { learnerId: 'm-rohan', sessionId: 'BK-1001', rating: 5, reviewText: 'Again' },
    now
  );
  assert.strictEqual(resRate2.ok, false);
  assert.match(resRate2.error, /already/i);

  // 16. Create offer with no time slot -> rejected; valid offer -> accepted
  const resInvalidOffer = engine.createOffer(
    state,
    {
      mentorId: 'm-priya',
      title: 'Empty Slots Test',
      category: 'Design',
      level: 'Beginner',
      duration: 30,
      creditCost: 2,
      slotTimes: []
    },
    now
  );
  assert.strictEqual(resInvalidOffer.ok, false);

  const resValidOffer = engine.createOffer(
    state,
    {
      mentorId: 'm-priya',
      title: 'Color & Typography Critique',
      category: 'Design',
      level: 'Intermediate',
      duration: 30,
      creditCost: 2,
      slotTimes: [new Date(now + 4 * 60 * 60000).toISOString()]
    },
    now
  );
  assert.strictEqual(resValidOffer.ok, true);
  state = resValidOffer.state;
  assert(engine.verifyAllBalances(state), 'All balances must reconcile after all operations');

  console.log('✓ All 16 core engine rule tests passed');
}

function invokeApi(handler, method, reqPath, body) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = reqPath;

    let rawBody = '';
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) {
        this.headers[k.toLowerCase()] = v;
      },
      end(chunk) {
        if (chunk) rawBody += String(chunk);
        resolve({
          status: this.statusCode,
          body: rawBody ? JSON.parse(rawBody) : null
        });
      }
    };

    handler(req, res).catch(reject);
    process.nextTick(() => {
      if (body !== undefined) {
        req.emit('data', Buffer.from(JSON.stringify(body)));
      }
      req.emit('end');
    });
  });
}

async function testHttpApiHandler() {
  const tmpDb = path.join(os.tmpdir(), `skillswap-test-${Date.now()}.json`);
  const handler = createApiHandler(tmpDb);

  try {
    const health = await invokeApi(handler, 'GET', '/api/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.body.ok, true);

    const reset = await invokeApi(handler, 'POST', '/api/reset', {});
    assert.strictEqual(reset.status, 200);
    assert.strictEqual(reset.body.state.offers.length, 15);

    const book = await invokeApi(handler, 'POST', '/api/bookings', {
      learnerId: 'm-aarav',
      offerId: 'off-4',
      slotId: 'slot-403'
    });
    assert.strictEqual(book.status, 201);
    assert.strictEqual(book.body.ok, true);
    assert.strictEqual(book.body.balance, 7);

    const cancel = await invokeApi(
      handler,
      'POST',
      `/api/bookings/${book.body.session.id}/cancel`,
      { memberId: 'm-aarav' }
    );
    assert.strictEqual(cancel.status, 200);
    assert.strictEqual(cancel.body.balance, 10);

    console.log('✓ API handler & persistence integration tests passed');
  } finally {
    if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb);
  }
}

(async () => {
  try {
    testEngineRules();
    await testHttpApiHandler();
    console.log('ALL TESTS PASSED');
  } catch (err) {
    console.error('TEST FAILED:', err);
    process.exit(1);
  }
})();
