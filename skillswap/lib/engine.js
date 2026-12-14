'use strict';

const STARTING_CREDITS = 10;
const MAX_ACTIVE_BOOKINGS = 3;
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const CATEGORIES = [
  'Programming',
  'Design',
  'Music',
  'Languages',
  'Data & Math',
  'Career & Soft Skills'
];

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const DURATIONS = [30, 60];

function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

function getMemberById(state, memberId) {
  return state.members.find((m) => m.id === memberId) || null;
}

function getMemberLedger(state, memberId) {
  return state.ledger.filter((entry) => entry.memberId === memberId);
}

function getMemberBalance(state, memberId) {
  const entries = getMemberLedger(state, memberId);
  const delta = entries.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  return STARTING_CREDITS + delta;
}

function verifyAllBalances(state) {
  return state.members.every((member) => {
    const computed = getMemberBalance(state, member.id);
    return Number.isFinite(computed) && computed >= 0;
  });
}

function getOfferRatingStats(state, offer) {
  const base = Array.isArray(offer.seedRatings) ? offer.seedRatings : [];
  const sessionRatings = state.sessions
    .filter((s) => s.offerId === offer.id && typeof s.rating === 'number')
    .map((s) => s.rating);
  const all = [...base, ...sessionRatings];
  if (all.length === 0) {
    return { average: 0, count: 0 };
  }
  const sum = all.reduce((acc, val) => acc + val, 0);
  return {
    average: Number((sum / all.length).toFixed(2)),
    count: all.length
  };
}

function getOpenSlots(offer, nowMs = Date.now()) {
  return offer.slots.filter(
    (slot) => !slot.bookedBySessionId && Date.parse(slot.startTime) > nowMs
  );
}

function getActiveLearnerBookings(state, learnerId) {
  return state.sessions.filter(
    (s) => s.learnerId === learnerId && s.status === 'Booked'
  );
}

function intervalsOverlap(startA, durationAMins, startB, durationBMins) {
  const endA = startA + durationAMins * 60 * 1000;
  const endB = startB + durationBMins * 60 * 1000;
  return startA < endB && startB < endA;
}

function isoOffset(nowMs, offsetMinutes) {
  // Round to nearest minute cleanly so UI displays tidy times
  const base = Math.floor(nowMs / 60000) * 60000;
  return new Date(base + offsetMinutes * 60000).toISOString();
}

function getInitialState(nowMs = Date.now()) {
  const members = [
    {
      id: 'm-aarav',
      name: 'Aarav Mehta',
      major: 'Computer Science · Year 3',
      bio: 'Algorithms, Python problem solving, and backend architecture.'
    },
    {
      id: 'm-priya',
      name: 'Priya Nair',
      major: 'Product Design · Year 4',
      bio: 'UI systems, Figma auto-layout, and accessible interfaces.'
    },
    {
      id: 'm-kabir',
      name: 'Kabir Sharma',
      major: 'Economics & Music · Year 2',
      bio: 'Acoustic fingerpicking, music theory, and conversational Spanish.'
    },
    {
      id: 'm-zoya',
      name: 'Zoya Khan',
      major: 'Data Science · Year 3',
      bio: 'SQL optimization, probability, and linear algebra intuition.'
    },
    {
      id: 'm-rohan',
      name: 'Rohan Verma',
      major: 'Information Systems · Year 4',
      bio: 'JavaScript DOM patterns, technical pitching, and Japanese basics.'
    }
  ];

  // Seed 15 offers (>= 12 required) across all categories and levels
  const offers = [
    {
      id: 'off-1',
      title: 'Python Problem Solving & DSA',
      description: 'Walk through sliding window, trees, and interview patterns with live debugging.',
      mentorId: 'm-aarav',
      category: 'Programming',
      level: 'Intermediate',
      duration: 60,
      creditCost: 3,
      seedRatings: [5, 5, 4, 5],
      slots: [
        { id: 'slot-101', startTime: isoOffset(nowMs, -35), bookedBySessionId: 'BK-1001' },
        { id: 'slot-102', startTime: isoOffset(nowMs, 180), bookedBySessionId: 'BK-1002' },
        { id: 'slot-103', startTime: isoOffset(nowMs, 75), bookedBySessionId: null },
        { id: 'slot-104', startTime: isoOffset(nowMs, 360), bookedBySessionId: null },
        { id: 'slot-105', startTime: isoOffset(nowMs, 1500), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-2',
      title: 'Git & GitHub Branching Clinic',
      description: 'Master rebasing, resolving merge conflicts cleanly, and pull request hygiene.',
      mentorId: 'm-aarav',
      category: 'Programming',
      level: 'Beginner',
      duration: 30,
      creditCost: 2,
      seedRatings: [5, 4],
      slots: [
        { id: 'slot-201', startTime: isoOffset(nowMs, 240), bookedBySessionId: null },
        { id: 'slot-202', startTime: isoOffset(nowMs, 1680), bookedBySessionId: null },
        { id: 'slot-203', startTime: isoOffset(nowMs, 3120), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-3',
      title: 'System Design Basics for Interviews',
      description: 'Caching, rate limiters, queues, and estimating scale for campus placements.',
      mentorId: 'm-aarav',
      category: 'Programming',
      level: 'Advanced',
      duration: 60,
      creditCost: 5,
      seedRatings: [5, 5, 5],
      slots: [
        { id: 'slot-301', startTime: isoOffset(nowMs, 420), bookedBySessionId: null },
        { id: 'slot-302', startTime: isoOffset(nowMs, 1920), bookedBySessionId: null },
        { id: 'slot-303', startTime: isoOffset(nowMs, 3360), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-4',
      title: 'Figma Auto-Layout & Components',
      description: 'Build responsive card grids, variants, and clean token libraries in one hour.',
      mentorId: 'm-priya',
      category: 'Design',
      level: 'Beginner',
      duration: 60,
      creditCost: 3,
      seedRatings: [5, 4, 5],
      slots: [
        { id: 'slot-401', startTime: isoOffset(nowMs, -120), bookedBySessionId: null }, // Past slot to test past block
        { id: 'slot-402', startTime: isoOffset(nowMs, 70), bookedBySessionId: null },   // < 2h slot for 50% refund test
        { id: 'slot-403', startTime: isoOffset(nowMs, 330), bookedBySessionId: null },  // > 5h slot for full refund test
        { id: 'slot-404', startTime: isoOffset(nowMs, 1440), bookedBySessionId: null }, // +24h slot (overlaps off-7)
        { id: 'slot-405', startTime: isoOffset(nowMs, 2880), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-5',
      title: 'Design Systems & Accessibility',
      description: 'Contrast ratios, keyboard focus order, and scalable component documentation.',
      mentorId: 'm-priya',
      category: 'Design',
      level: 'Intermediate',
      duration: 60,
      creditCost: 4,
      seedRatings: [4, 5, 4],
      slots: [
        { id: 'slot-501', startTime: isoOffset(nowMs, 500), bookedBySessionId: null },
        { id: 'slot-502', startTime: isoOffset(nowMs, 2040), bookedBySessionId: null },
        { id: 'slot-503', startTime: isoOffset(nowMs, 3600), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-6',
      title: 'Portfolio Critique & Case Studies',
      description: 'Tighten storytelling and visual hierarchy on your UX portfolio before applications.',
      mentorId: 'm-priya',
      category: 'Career & Soft Skills',
      level: 'Advanced',
      duration: 30,
      creditCost: 5,
      seedRatings: [5, 5, 4, 5],
      slots: [
        // Fully booked offer (0 open future slots)
        { id: 'slot-601', startTime: isoOffset(nowMs, 1560), bookedBySessionId: 'BK-1003' }
      ]
    },
    {
      id: 'off-7',
      title: 'Acoustic Guitar Fingerpicking',
      description: 'Learn alternating thumb bass and smooth chord transitions for folk songs.',
      mentorId: 'm-kabir',
      category: 'Music',
      level: 'Beginner',
      duration: 30,
      creditCost: 2,
      seedRatings: [5, 5, 4],
      slots: [
        { id: 'slot-701', startTime: isoOffset(nowMs, 80), bookedBySessionId: null },
        { id: 'slot-702', startTime: isoOffset(nowMs, 350), bookedBySessionId: null },
        { id: 'slot-703', startTime: isoOffset(nowMs, 1440), bookedBySessionId: null }, // overlaps off-4 slot-404
        { id: 'slot-704', startTime: isoOffset(nowMs, 2940), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-8',
      title: 'Conversational Spanish Starter',
      description: 'Real-world travel dialogues, pronunciation drills, and essential verb framing.',
      mentorId: 'm-kabir',
      category: 'Languages',
      level: 'Beginner',
      duration: 60,
      creditCost: 3,
      seedRatings: [4, 4, 5],
      slots: [
        { id: 'slot-801', startTime: isoOffset(nowMs, 95), bookedBySessionId: null },
        { id: 'slot-802', startTime: isoOffset(nowMs, 390), bookedBySessionId: null },
        { id: 'slot-803', startTime: isoOffset(nowMs, 2160), bookedBySessionId: null },
        { id: 'slot-804', startTime: isoOffset(nowMs, 4320), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-9',
      title: 'Music Theory & Chord Progressions',
      description: 'Diatonic harmony, seventh chords, and writing progressions by ear.',
      mentorId: 'm-kabir',
      category: 'Music',
      level: 'Intermediate',
      duration: 30,
      creditCost: 1,
      seedRatings: [4, 5],
      slots: [
        { id: 'slot-901', startTime: isoOffset(nowMs, 270), bookedBySessionId: null },
        { id: 'slot-902', startTime: isoOffset(nowMs, 1740), bookedBySessionId: null },
        { id: 'slot-903', startTime: isoOffset(nowMs, 3900), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-10',
      title: 'SQL Joins & Query Optimization',
      description: 'CTEs, window functions, indexing basics, and reading query execution plans.',
      mentorId: 'm-zoya',
      category: 'Data & Math',
      level: 'Intermediate',
      duration: 60,
      creditCost: 3,
      seedRatings: [5, 5, 4, 5],
      slots: [
        { id: 'slot-1001', startTime: isoOffset(nowMs, 85), bookedBySessionId: null },
        { id: 'slot-1002', startTime: isoOffset(nowMs, 345), bookedBySessionId: null }, // overlaps off-4 slot-403 (+330)
        { id: 'slot-1003', startTime: isoOffset(nowMs, 1800), bookedBySessionId: null },
        { id: 'slot-1004', startTime: isoOffset(nowMs, 4000), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-11',
      title: 'Linear Algebra Intuition',
      description: 'Visualizing eigenvectors, projections, and matrix transformations for ML.',
      mentorId: 'm-zoya',
      category: 'Data & Math',
      level: 'Beginner',
      duration: 60,
      creditCost: 2,
      seedRatings: [4, 5, 4],
      slots: [
        { id: 'slot-1101', startTime: isoOffset(nowMs, 600), bookedBySessionId: null },
        { id: 'slot-1102', startTime: isoOffset(nowMs, 2280), bookedBySessionId: null },
        { id: 'slot-1103', startTime: isoOffset(nowMs, 4500), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-12',
      title: 'Applied Statistics & A/B Testing',
      description: 'Hypothesis testing, p-values, sample power, and avoiding common pitfalls.',
      mentorId: 'm-zoya',
      category: 'Data & Math',
      level: 'Advanced',
      duration: 60,
      creditCost: 5,
      seedRatings: [5, 4, 5],
      slots: [
        { id: 'slot-1201', startTime: isoOffset(nowMs, 480), bookedBySessionId: null },
        { id: 'slot-1202', startTime: isoOffset(nowMs, 2500), bookedBySessionId: null },
        { id: 'slot-1203', startTime: isoOffset(nowMs, 5100), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-13',
      title: 'Modern JavaScript Async & DOM',
      description: 'Promises, async/await error handling, event delegation, and state patterns.',
      mentorId: 'm-rohan',
      category: 'Programming',
      level: 'Intermediate',
      duration: 60,
      creditCost: 4,
      seedRatings: [5, 4, 4],
      slots: [
        { id: 'slot-1301', startTime: isoOffset(nowMs, 2600), bookedBySessionId: 'BK-1004' },
        { id: 'slot-1302', startTime: isoOffset(nowMs, 300), bookedBySessionId: null },
        { id: 'slot-1303', startTime: isoOffset(nowMs, 1620), bookedBySessionId: null },
        { id: 'slot-1304', startTime: isoOffset(nowMs, 3800), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-14',
      title: 'Technical Presentation & Pitching',
      description: 'Structure project demos clearly for hackathons and capstone evaluations.',
      mentorId: 'm-rohan',
      category: 'Career & Soft Skills',
      level: 'Beginner',
      duration: 30,
      creditCost: 2,
      seedRatings: [4, 5],
      slots: [
        { id: 'slot-1401', startTime: isoOffset(nowMs, 450), bookedBySessionId: null },
        { id: 'slot-1402', startTime: isoOffset(nowMs, 2100), bookedBySessionId: null },
        { id: 'slot-1403', startTime: isoOffset(nowMs, 4800), bookedBySessionId: null }
      ]
    },
    {
      id: 'off-15',
      title: 'Japanese Hiragana & Everyday Phrases',
      description: 'Read basic hiragana signs and practice polite introductions in 30 minutes.',
      mentorId: 'm-rohan',
      category: 'Languages',
      level: 'Beginner',
      duration: 30,
      creditCost: 1,
      seedRatings: [5, 4, 5],
      slots: [
        { id: 'slot-1501', startTime: isoOffset(nowMs, 210), bookedBySessionId: null },
        { id: 'slot-1502', startTime: isoOffset(nowMs, 1980), bookedBySessionId: null },
        { id: 'slot-1503', startTime: isoOffset(nowMs, 5400), bookedBySessionId: null }
      ]
    }
  ];

  // Seed 4 realistic bookings so Mentor Desk & low-credit / limit edge cases are immediately testable,
  // while Aarav Mehta (default active member) starts with clean 10 credits & 0 learner bookings!
  const sessions = [
    {
      id: 'BK-1001',
      offerId: 'off-1',
      offerTitle: 'Python Problem Solving & DSA',
      category: 'Programming',
      mentorId: 'm-aarav',
      mentorName: 'Aarav Mehta',
      learnerId: 'm-rohan',
      learnerName: 'Rohan Verma',
      slotId: 'slot-101',
      startTime: offers[0].slots[0].startTime, // -35m (already started -> Aarav can mark Completed!)
      duration: 60,
      creditCost: 3,
      status: 'Booked',
      createdAt: isoOffset(nowMs, -180),
      cancelledAt: null,
      completedAt: null,
      refundAmount: null,
      rating: null,
      reviewText: null,
      ratedAt: null
    },
    {
      id: 'BK-1002',
      offerId: 'off-1',
      offerTitle: 'Python Problem Solving & DSA',
      category: 'Programming',
      mentorId: 'm-aarav',
      mentorName: 'Aarav Mehta',
      learnerId: 'm-kabir',
      learnerName: 'Kabir Sharma',
      slotId: 'slot-102',
      startTime: offers[0].slots[1].startTime, // +180m (future -> Aarav CANNOT complete yet!)
      duration: 60,
      creditCost: 3,
      status: 'Booked',
      createdAt: isoOffset(nowMs, -90),
      cancelledAt: null,
      completedAt: null,
      refundAmount: null,
      rating: null,
      reviewText: null,
      ratedAt: null
    },
    {
      id: 'BK-1003',
      offerId: 'off-6',
      offerTitle: 'Portfolio Critique & Case Studies',
      category: 'Career & Soft Skills',
      mentorId: 'm-priya',
      mentorName: 'Priya Nair',
      learnerId: 'm-zoya',
      learnerName: 'Zoya Khan',
      slotId: 'slot-601',
      startTime: offers[5].slots[0].startTime,
      duration: 30,
      creditCost: 5,
      status: 'Booked',
      createdAt: isoOffset(nowMs, -120),
      cancelledAt: null,
      completedAt: null,
      refundAmount: null,
      rating: null,
      reviewText: null,
      ratedAt: null
    },
    {
      id: 'BK-1004',
      offerId: 'off-13',
      offerTitle: 'Modern JavaScript Async & DOM',
      category: 'Programming',
      mentorId: 'm-rohan',
      mentorName: 'Rohan Verma',
      learnerId: 'm-zoya',
      learnerName: 'Zoya Khan',
      slotId: 'slot-1301',
      startTime: offers[12].slots[0].startTime,
      duration: 60,
      creditCost: 4,
      status: 'Booked',
      createdAt: isoOffset(nowMs, -60),
      cancelledAt: null,
      completedAt: null,
      refundAmount: null,
      rating: null,
      reviewText: null,
      ratedAt: null
    }
  ];

  // Note: Zoya spent 5 + 4 = 9 credits -> 1 credit remaining (so trying any 2..5cr offer fails balance check,
  // or cancel BK-1004 (+4 = 5cr) or BK-1003 (+5) to test!). Wait: let's make BK-1003 cost 3? No, off-6 costs 5, off-13 costs 4.
  // Actually let's check: if Zoya has 1 credit, she can test 1-credit booking (allowed) or 2+ credit (blocked).
  // Even better: if Zoya only had a 3-credit booking? No, Aarav can also book two 3-credit sessions (10 -> 7 -> 4) and then try a 5-credit session!
  // Let's keep BK-1003 & BK-1004 with matching ledger entries so every member's balance reconciles to 10 + sum(ledger)!
  const ledger = [
    {
      id: 'TX-2001',
      memberId: 'm-rohan',
      type: 'booking',
      amount: -3,
      sessionId: 'BK-1001',
      offerTitle: 'Python Problem Solving & DSA',
      createdAt: isoOffset(nowMs, -180),
      note: 'Booked session with Aarav Mehta'
    },
    {
      id: 'TX-2002',
      memberId: 'm-kabir',
      type: 'booking',
      amount: -3,
      sessionId: 'BK-1002',
      offerTitle: 'Python Problem Solving & DSA',
      createdAt: isoOffset(nowMs, -90),
      note: 'Booked session with Aarav Mehta'
    },
    {
      id: 'TX-2003',
      memberId: 'm-zoya',
      type: 'booking',
      amount: -5,
      sessionId: 'BK-1003',
      offerTitle: 'Portfolio Critique & Case Studies',
      createdAt: isoOffset(nowMs, -120),
      note: 'Booked session with Priya Nair'
    },
    {
      id: 'TX-2004',
      memberId: 'm-zoya',
      type: 'booking',
      amount: -4,
      sessionId: 'BK-1004',
      offerTitle: 'Modern JavaScript Async & DOM',
      createdAt: isoOffset(nowMs, -60),
      note: 'Booked session with Rohan Verma'
    }
  ];

  return {
    version: 1,
    activeMemberId: 'm-aarav',
    nextOfferSeq: 16,
    nextSlotSeq: 1600,
    nextBookingSeq: 1005,
    nextTxSeq: 2005,
    members,
    offers,
    sessions,
    ledger
  };
}

function bookSession(inputState, { learnerId, offerId, slotId }, nowMs = Date.now()) {
  const state = cloneState(inputState);
  const learner = getMemberById(state, learnerId);
  if (!learner) {
    return { ok: false, error: 'Selected member was not found.' };
  }

  const offer = state.offers.find((o) => o.id === offerId);
  if (!offer) {
    return { ok: false, error: 'Skill offer was not found.' };
  }

  const mentor = getMemberById(state, offer.mentorId);
  if (!mentor) {
    return { ok: false, error: 'Offer mentor was not found.' };
  }

  // Rule 5: Cannot book own offer
  if (offer.mentorId === learnerId) {
    return { ok: false, error: 'Blocked: You cannot book your own skill offer.' };
  }

  const slot = offer.slots.find((s) => s.id === slotId);
  if (!slot) {
    return { ok: false, error: 'Selected time slot does not exist.' };
  }

  // Rule 2a: Slot already taken
  if (slot.bookedBySessionId) {
    return {
      ok: false,
      error: 'Blocked: This slot is already taken by another learner.'
    };
  }

  // Rule 2b: Slot in the past
  const slotStartMs = Date.parse(slot.startTime);
  if (!Number.isFinite(slotStartMs) || slotStartMs <= nowMs) {
    return {
      ok: false,
      error: 'Blocked: This time slot is in the past and cannot be booked.'
    };
  }

  // Rule 3: Max 3 active bookings per learner
  const activeBookings = getActiveLearnerBookings(state, learnerId);
  if (activeBookings.length >= MAX_ACTIVE_BOOKINGS) {
    return {
      ok: false,
      error: `Blocked: Booking limit reached (${MAX_ACTIVE_BOOKINGS} active bookings maximum). Complete or cancel an existing session first.`
    };
  }

  // Rule 4: No overlapping time with existing active bookings
  const conflict = activeBookings.find((existing) =>
    intervalsOverlap(
      slotStartMs,
      offer.duration,
      Date.parse(existing.startTime),
      existing.duration
    )
  );
  if (conflict) {
    return {
      ok: false,
      error: `Blocked: Time conflict with your active booking ${conflict.id} (${conflict.offerTitle}).`
    };
  }

  // Rule 1: Enough credits
  const balance = getMemberBalance(state, learnerId);
  if (balance < offer.creditCost) {
    return {
      ok: false,
      error: `Blocked: Not enough credits. This session costs ${offer.creditCost} credits, and your balance is ${balance}.`
    };
  }

  const bookingId = `BK-${state.nextBookingSeq++}`;
  const nowIso = new Date(nowMs).toISOString();

  slot.bookedBySessionId = bookingId;

  const session = {
    id: bookingId,
    offerId: offer.id,
    offerTitle: offer.title,
    category: offer.category,
    mentorId: mentor.id,
    mentorName: mentor.name,
    learnerId: learner.id,
    learnerName: learner.name,
    slotId: slot.id,
    startTime: slot.startTime,
    duration: offer.duration,
    creditCost: offer.creditCost,
    status: 'Booked',
    createdAt: nowIso,
    cancelledAt: null,
    completedAt: null,
    refundAmount: null,
    rating: null,
    reviewText: null,
    ratedAt: null
  };

  state.sessions.push(session);

  state.ledger.push({
    id: `TX-${state.nextTxSeq++}`,
    memberId: learner.id,
    type: 'booking',
    amount: -offer.creditCost,
    sessionId: bookingId,
    offerTitle: offer.title,
    createdAt: nowIso,
    note: `Booked session with ${mentor.name}`
  });

  return {
    ok: true,
    state,
    session,
    balance: getMemberBalance(state, learner.id),
    message: `Booking confirmed (${bookingId}). ${offer.creditCost} credits deducted.`
  };
}

function cancelSession(inputState, { memberId, sessionId }, nowMs = Date.now()) {
  const state = cloneState(inputState);
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) {
    return { ok: false, error: 'Booking not found.' };
  }

  if (session.learnerId !== memberId) {
    return { ok: false, error: 'Only the learner who booked this session can cancel it.' };
  }

  if (session.status !== 'Booked') {
    return {
      ok: false,
      error: `Blocked: Cannot cancel a session with status "${session.status}".`
    };
  }

  const startMs = Date.parse(session.startTime);
  const msUntilStart = startMs - nowMs;
  const isFullRefund = msUntilStart >= TWO_HOURS_MS;
  const refundAmount = isFullRefund
    ? session.creditCost
    : Math.floor(session.creditCost * 0.5);

  const nowIso = new Date(nowMs).toISOString();
  session.status = 'Cancelled';
  session.cancelledAt = nowIso;
  session.refundAmount = refundAmount;

  // Release the slot back to the marketplace
  const offer = state.offers.find((o) => o.id === session.offerId);
  if (offer) {
    const slot = offer.slots.find((sl) => sl.id === session.slotId);
    if (slot) {
      slot.bookedBySessionId = null;
    }
  }

  state.ledger.push({
    id: `TX-${state.nextTxSeq++}`,
    memberId: session.learnerId,
    type: 'refund',
    amount: refundAmount,
    sessionId: session.id,
    offerTitle: session.offerTitle,
    createdAt: nowIso,
    note: isFullRefund
      ? 'Full refund (cancelled >= 2h before start)'
      : '50% refund rounded down (cancelled < 2h before start)'
  });

  return {
    ok: true,
    state,
    session,
    refundAmount,
    isFullRefund,
    balance: getMemberBalance(state, session.learnerId),
    message: isFullRefund
      ? `Session ${session.id} cancelled. Full refund of ${refundAmount} credit(s) issued and slot reopened.`
      : `Session ${session.id} cancelled under 2 hours before start. 50% refund of ${refundAmount} credit(s) issued and slot reopened.`
  };
}

function completeSession(inputState, { mentorId, sessionId }, nowMs = Date.now()) {
  const state = cloneState(inputState);
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) {
    return { ok: false, error: 'Booking not found.' };
  }

  if (session.mentorId !== mentorId) {
    return { ok: false, error: 'Only the assigned mentor can mark this session completed.' };
  }

  if (session.status === 'Cancelled') {
    return { ok: false, error: 'Blocked: Cannot mark a cancelled session as completed.' };
  }

  if (session.status === 'Completed') {
    return { ok: false, error: 'Blocked: This session is already marked as completed.' };
  }

  const startMs = Date.parse(session.startTime);
  if (nowMs < startMs) {
    return {
      ok: false,
      error: 'Blocked: You can only mark a session as completed after its scheduled start time.'
    };
  }

  const nowIso = new Date(nowMs).toISOString();
  session.status = 'Completed';
  session.completedAt = nowIso;

  state.ledger.push({
    id: `TX-${state.nextTxSeq++}`,
    memberId: mentorId,
    type: 'earning',
    amount: session.creditCost,
    sessionId: session.id,
    offerTitle: session.offerTitle,
    createdAt: nowIso,
    note: `Earned for teaching ${session.learnerName}`
  });

  return {
    ok: true,
    state,
    session,
    balance: getMemberBalance(state, mentorId),
    message: `Session ${session.id} marked completed. +${session.creditCost} credit(s) added to your wallet.`
  };
}

function rateSession(inputState, { learnerId, sessionId, rating, reviewText }, nowMs = Date.now()) {
  const state = cloneState(inputState);
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) {
    return { ok: false, error: 'Session not found.' };
  }

  if (session.learnerId !== learnerId) {
    return { ok: false, error: 'Only the learner can rate this session.' };
  }

  if (session.status !== 'Completed') {
    return { ok: false, error: 'Blocked: Only completed sessions can be rated.' };
  }

  if (session.rating !== null) {
    return { ok: false, error: 'Blocked: You have already submitted a rating for this session.' };
  }

  const numericRating = Number(rating);
  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    return { ok: false, error: 'Invalid rating: choose a whole number from 1 to 5.' };
  }

  session.rating = numericRating;
  session.reviewText = String(reviewText || '').trim().slice(0, 240);
  session.ratedAt = new Date(nowMs).toISOString();

  const offer = state.offers.find((o) => o.id === session.offerId);
  const stats = offer ? getOfferRatingStats(state, offer) : { average: numericRating, count: 1 };

  return {
    ok: true,
    state,
    session,
    ratingStats: stats,
    message: `Thank you! Rated ${numericRating}/5. Offer average is now ${stats.average} (${stats.count} reviews).`
  };
}

function createOffer(
  inputState,
  { mentorId, title, description, category, level, duration, creditCost, slotTimes },
  nowMs = Date.now()
) {
  const state = cloneState(inputState);
  const mentor = getMemberById(state, mentorId);
  if (!mentor) {
    return { ok: false, error: 'Selected mentor was not found.' };
  }

  const cleanTitle = String(title || '').trim();
  if (cleanTitle.length < 3) {
    return { ok: false, error: 'Offer title must be at least 3 characters long.' };
  }

  if (!CATEGORIES.includes(category)) {
    return { ok: false, error: 'Select a valid skill category.' };
  }

  if (!LEVELS.includes(level)) {
    return { ok: false, error: 'Select a valid skill level (Beginner, Intermediate, or Advanced).' };
  }

  const numericDuration = Number(duration);
  if (!DURATIONS.includes(numericDuration)) {
    return { ok: false, error: 'Duration must be 30 or 60 minutes.' };
  }

  const numericCost = Number(creditCost);
  if (!Number.isInteger(numericCost) || numericCost < 1 || numericCost > 5) {
    return { ok: false, error: 'Credit cost must be a whole number between 1 and 5.' };
  }

  if (!Array.isArray(slotTimes) || slotTimes.length === 0) {
    return { ok: false, error: 'Add at least one future time slot for your offer.' };
  }

  const parsedTimes = [];
  for (const raw of slotTimes) {
    const str = String(raw || '').trim();
    if (!str) continue;
    const ms = Date.parse(str);
    if (!Number.isFinite(ms)) {
      return { ok: false, error: `Invalid date/time format: "${str}".` };
    }
    if (ms <= nowMs) {
      return { ok: false, error: 'All time slots must be in the future.' };
    }
    if (ms > nowMs + SEVEN_DAYS_MS + 5 * 60 * 1000) {
      return { ok: false, error: 'All time slots must fall within the next 7 days.' };
    }
    parsedTimes.push(ms);
  }

  if (parsedTimes.length === 0) {
    return { ok: false, error: 'Add at least one valid future time slot.' };
  }

  // Sort and prevent overlapping slots within the same offer
  parsedTimes.sort((a, b) => a - b);
  for (let i = 1; i < parsedTimes.length; i++) {
    if (intervalsOverlap(parsedTimes[i - 1], numericDuration, parsedTimes[i], numericDuration)) {
      return { ok: false, error: 'Time slots on the same offer cannot overlap each other.' };
    }
  }

  const offerId = `off-${state.nextOfferSeq++}`;
  const slots = parsedTimes.map((ms) => ({
    id: `slot-${state.nextSlotSeq++}`,
    startTime: new Date(ms).toISOString(),
    bookedBySessionId: null
  }));

  const newOffer = {
    id: offerId,
    title: cleanTitle,
    description: String(description || '').trim() || `Peer mentoring session with ${mentor.name}.`,
    mentorId: mentor.id,
    category,
    level,
    duration: numericDuration,
    creditCost: numericCost,
    seedRatings: [],
    slots
  };

  state.offers.unshift(newOffer);

  return {
    ok: true,
    state,
    offer: newOffer,
    message: `Offer "${cleanTitle}" published with ${slots.length} open slot(s).`
  };
}

function getMarketplaceSummary(state, nowMs = Date.now()) {
  return state.offers.map((offer) => {
    const mentor = getMemberById(state, offer.mentorId);
    const ratingStats = getOfferRatingStats(state, offer);
    const openSlots = getOpenSlots(offer, nowMs);
    return {
      ...offer,
      mentorName: mentor ? mentor.name : 'Unknown',
      averageRating: ratingStats.average,
      ratingCount: ratingStats.count,
      openSlotsCount: openSlots.length
    };
  });
}

module.exports = {
  STARTING_CREDITS,
  MAX_ACTIVE_BOOKINGS,
  TWO_HOURS_MS,
  SEVEN_DAYS_MS,
  CATEGORIES,
  LEVELS,
  DURATIONS,
  getInitialState,
  getMemberById,
  getMemberLedger,
  getMemberBalance,
  verifyAllBalances,
  getOfferRatingStats,
  getOpenSlots,
  getActiveLearnerBookings,
  getMarketplaceSummary,
  bookSession,
  cancelSession,
  completeSession,
  rateSession,
  createOffer
};
