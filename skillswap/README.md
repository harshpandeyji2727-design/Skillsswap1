# SkillSwap — Peer Skill Exchange & Time-Credit Platform

**Student Roll Number:** `2601070095`

## Overview
SkillSwap is a responsive full-stack web application (HTML, CSS, Vanilla JavaScript + Node.js REST API) where students teach skills they know, learn skills they need, and exchange time credits instead of money.

## Implemented Features
- **Skill Marketplace**: 15 seeded skill offers across 6 categories (`Programming`, `Design`, `Music`, `Languages`, `Data & Math`, `Career & Soft Skills`) with search by title/mentor, category & level filters, sorting (rating, credit cost, open slots), personalized recommendations, `Fully Booked` disabling, and self-booking protection.
- **Credit Wallet**: 10 starting credits per member, live reconciled balance (`10 + sum(ledger entries)`), complete transaction ledger (`booking`, `refund`, `earning`), and CSV export.
- **Session Booking**: 7-day time slots (1 learner per slot), immediate credit deduction, unique `BK-xxxx` booking ID confirmation, and all 5 booking validation blocks (insufficient credits, taken/past slot, max 3 active bookings, overlapping times, self-booking).
- **My Sessions**: Status lifecycle (`Booked`, `Completed`, `Cancelled`), list + 7-day calendar views, 2-hour cancellation refund policy (`100%` refund `>= 2h` before start, `50%` rounded down `< 2h`, slot release), and one-time `1–5` star ratings that update offer averages.
- **Mentor Desk**: Incoming learner bookings sorted by start time, completion restricted to after start time (crediting mentor wallet on completion, blocking cancelled/early completions), and validated offer creation form.
- **Extras**: Top Mentors Leaderboard, Demo Member Switcher, Dark Mode, Reset Demo, 3D interactive card tilt & ambient canvas, and page-refresh persistence (`localStorage` + backend JSON API).

## Run Locally
```bash
npm start
```
Then open `http://localhost:3000`.

## Run Tests
```bash
npm test
```
