# Guest practice: 3 free tests without login (2026-12-08) — APPROVED (3 × 20 Qs), built, migration APPLIED 2026-12-08 (grants verified: anon/authenticated none, service_role yes)

## Purpose
A visitor from Google or WhatsApp can take a practice test straight away, with no sign-up. After 3 tests, the next one asks them to create a free account. Goal: more people start a test, and the sign-up comes once they have seen the value.

## Scope
- Web only (static home, past-paper and subject pages). The Android app already requires login.
- Banks: **public PYQ banks only** (`pyq`, `pyq2`, `pyq4`), whose answers and explanations are already public on the archive. Never mock, testseries, vettri, CA or subject banks (paid or gated content).
- Out of scope: saving guest history, streaks, revision and seen-questions (all need a user id).

## Architecture
- **Guest id:** `POST /api/guest/start` sets an HttpOnly, Secure, SameSite=Lax cookie `tm_guest` (random 128-bit id, 90 days). The server stores nothing for a guest except a usage row.
- **Table `guest_test_usage`** (guest_id uuid pk, tests_used int, ip_hash text, first_seen, last_seen). No RLS read for anon or users; service role only.
- **Endpoints** (no `requireAuth`, own rate limiter):
  - `POST /api/guest/quiz { source: paper|subject, key, group? }` checks `tests_used < 3`, draws **20 questions** from the allow-listed bank, returns them **without** `correct_answer` and explanation, plus a signed short-lived `attempt` token (HMAC of guest_id + question ids + expiry 3 h). Increments `tests_used` atomically on draw (charge-at-start, same as credits).
  - `POST /api/guest/grade { attempt, answers }` verifies the token, grades server-side, returns score + per-question correct answer + explanation.
  - Limit reached: 402-style `{ error: 'guest_limit', used: 3 }`, and the page shows the sign-up sheet.
- **Abuse guards:** per-IP cap (e.g. 15 guest tests / day per hashed IP; generous because Jio users share IPs through carrier NAT); per-guest 30 requests / hour; bank allow-list enforced server-side.
- **Client:** the static pages' "Practise" button opens a lightweight quiz runner (reuses the practice-page quiz UI from `scripts/practice/build.mjs`). A banner shows "2 of 3 free tests left". After the 3rd result: "Create a free account to keep practising and save your scores."
- **Carry-over (nice to have):** at sign-up, the last guest result is attached to the new account as a completed `test_sessions` row, so the first score is not lost.

## Impact map
- `server/src/routes/` new `guest.ts`; `server/src/index.ts` mounts it. Must NOT import `requireAuth` paths or the credits module.
- `lib/credits.ts`: untouched. Guest tests cost nothing and give no credits.
- DB: new table + migration (self-hosted DDL path via Studio pg-meta; see crm-migration-pending memory).
- Static pages: `scripts/qbank/render.mjs` (button + runner script), `scripts/practice/build.mjs` runner reused. Archive rebuild + deploy.
- nginx CSP: same-origin API, no change expected. Verify `connect-src`.
- Signup flow: optional carry-over reads the `tm_guest` cookie on register.
- Analytics: GA4 events `guest_test_start`, `guest_test_done`, `guest_limit_hit`, `signup_from_guest`.

## Edge cases and failure modes
- Cookie cleared / incognito: a new guest id gets 3 more tests. Accepted: this is a sign-up nudge, not a paywall; the per-IP cap bounds abuse. Stated plainly so nobody treats it as security.
- Cookies blocked: `/guest/start` can't persist, so the runner shows the sign-up sheet (no infinite free tests).
- Signed-in visitor: the button goes to the app's normal flow (credits apply), never the guest path.
- Refresh mid-test: the test was already counted at draw; the attempt token lets the same draw be graded within 3 h.
- Tampered token or answers: HMAC fails → 400; answers outside A–E ignored.
- Bank with fewer than 20 questions for a subject/group: serve what exists, never pad.
- Scraping: the questions are already public on the archive; rate limits stop bulk pulls of the grading endpoint.

## Decisions (user, 2026-12-08)
1. **3** free tests. 2. **20 questions** each.

## As built
- Sets: `scripts/qbank/build.mjs` writes `server/_qbank/guest-sets.json` (`paper:<slug>`, `unit:<key>`, `unit:<key>:g1|g2|g4`; 64 sets). The server re-reads it on mtime change.
- Runner: `/questions/practise/?set=…` (noindex) from `scripts/qbank/guest.mjs`; "free test" block on paper pages and subject pages (All exams + each group with ≥10 Qs). KaTeX self-hosted under `/questions/katex/` (CSP is script-src 'self').
- API: `GET /api/guest/status` (sets cookie, path `/api/guest`), `POST /api/guest/quiz {set}`, `POST /api/guest/grade {attempt, answers}`. Counting via `guest_take_test()` RPC (one transaction: guest cap, then IP cap, undo on IP cap).
- Carry-over to a new account: not built (nice-to-have).

## Acceptance criteria
- G1 A logged-out visitor can start and finish 3 tests; the 4th start returns `guest_limit` and shows the sign-up sheet.
- G2 Questions arrive without `correct_answer`/explanation; grading returns them only after submit.
- G3 Only `pyq`/`pyq2`/`pyq4` can be drawn; any other bank → 400.
- G4 Tampered attempt token → 400; expired → 410 with a "start again" message.
- G5 A signed-in user never hits the guest endpoints from the UI.
- G6 Per-IP cap and per-guest rate limit return 429.
- G7 Works with JS on at 320 px in Tamil; the sign-up sheet is keyboard-accessible.
