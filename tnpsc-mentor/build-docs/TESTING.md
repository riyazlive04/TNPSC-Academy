# Testing

## Home page v2, Part A (2026-12-23)
- Archive built from the fresh VPS export: qbank verify "No problems found" (5,650 sitemap URLs); CA archive build + verify clean; practice pages rebuilt.
- verify.mjs flagged `#group-1` menu links as dead: the checker treated the #fragment as part of the file. Fixed in the checker (split on ? and #).
- webPageKit test updated: the old right-sidebar class was the requirement; the user changed it to left. New assertions: left grid + order-first + content still first in DOM.
- Headless Chrome (playwright, reduced motion) on a local server: 1366 px desktop and 320 px Tamil phone, 0 px horizontal overflow, no page errors; dropdown opens and Esc closes it; phone Menu lists everything. Bugs found + fixed: stats strip lost the shell side padding; phone menu panel was trapped by the header's backdrop-filter (position:fixed -> absolute under the header); 4 start boxes wrapped 3+1.
- Client 247/247. Not checked: Lighthouse a11y score (A4), CA strip SSI (only on nginx).

## Guest practice (2026-12-08)
- `server/src/__tests__/guest.test.ts` (7): attempt token round-trip, tamper → null (G4), expiry → 'expired' (G4), sample distinct/no padding, grading against the bank key + junk answers ignored (G2). All pass.
- `scripts/qbank/verify.mjs` failed first: it treated `?set=` links as dead paths. Root cause in the checker (query string is not a file), fixed there; no links were weakened.
- Browser preview 2026-12-09 (built pages on :4178 + a scratchpad stand-in for /api/guest, since the local key can't reach the DB): 3 tests, results with explanations + KaTeX, sign-up panel after the 3rd, reload keeps it locked. Bugs found and fixed:
  - Tamil mode showed BLANK questions: 2,291 of 5,273 PYQs have no Tamil text and the English span carried `l-en`. Fix in the runner's `pair()`: no Tamil → English span has no language class.
  - "No sign-up needed" bar stayed visible after the limit: `.gt-bar{display:flex}` beat `[hidden]`. Fix: `.gt-bar[hidden]{display:none}`.
  - Not checked: 320 px width (browser window would not resize).
- Migration applied 2026-12-08. Local run blocked: server/.env.local holds a service key the self-hosted gateway rejects (401), and the gateway only answers 127.0.0.1. E2E script ready (scratchpad guest-e2e.mjs). Not yet run.
- Pre-ship 2026-12-23: server 96/96, client 247/247, both tsc clean. Archive rebuilt on the VPS: verify.mjs "No problems found" (5,573 Qs, 5,650 sitemap URLs).
- Live 2026-12-23 (curl against app.tnpscmentors.in, Origin tnpscmentors.in): status 3 left; quiz returns 20 Qs with no correct_answer/explanation (G2); grade returns them; tampered token 400 (G4); set `mock:1` 400 (G3); 4th draw 402 guest_limit (G1); CORS allow-origin apex + credentials; runner page 200; www 301 to apex. Not checked live: 320 px Tamil (G7), signed-in redirect (G5), 429 caps (G6).

## Question keyword search, admin in-app (2026-12-02)
| Test | Maps to | Result |
|---|---|---|
| `server/src/__tests__/adminQuestionSearch.test.ts` (9): real admin router in a test Express app, auth mocked, in-memory PostgREST fake | AC10 (401/403 for non-admins, PYQ only, hidden rows included, full rows), AC2/AC3/AC4/AC9 query rules, paging past the 1,000-row cap (1,500 rows -> exact counts, 200 returned), 400 on empty/short/over-200 queries, wildcard/PostgREST syntax stripped | 9/9 pass |
| Read-only run of the same query sequence on the VPS against the live DB | PostgREST `or`/`ilike` syntax, Tamil matching, paging | "vaikom" 4, "வைக்கம்" 10, "article 356" 5, "group 4 thirukkural" 4, "the" 3,612 across 14 years, hostile input 0 |
| Playwright on `vite` dev with stubbed API: admin desktop, admin 320 px Tamil, student | AC10 UI: grouped by year with counts, hidden badge, editor opens; student redirected and search API never called; no sideways scroll | pass, 0 page errors |
| Regression: app vitest, server vitest, both `tsc --noEmit`, `vite build`, eslint on touched files | AdminQuestionsPage (row moved to components/Admin/AdminQuestionRow.tsx), AppLayout nav, App routes | 247 + 89 tests pass; builds clean; only 2 pre-existing lint warnings |

## Question keyword search, public archive (2026-12-02)
| Test | Maps to | Result |
|---|---|---|
| `src/__tests__/qbankSearch.test.ts` (16): indexEntry, parseQuery, runSearch, embedded page script vs DOM stubs | AC2 matches + links, AC3 year grouping/counts/order, AC4 AND + EN/TA, AC8 no fetch without a query, AC9 exam/year filters, XSS escaping, 200 cap, fetch failure | 16/16 pass |
| `verify.mjs` new checks: every index path is a built page, exam/year valid, search page noindex, not in any sitemap | AC2, AC5, AC6 | pass: 5,273 questions, 14 years |
| Playwright on local `serve.mjs`: desktop + 320 px EN/TA/both, "vaikom", "வைக்கம்", "article 356 group 4", `<img onerror>` query | AC1, AC7 | results render, 0 page errors, injection shown as text |
| Failure found: header icon made 320–389 px phones scroll sideways (+45 px; Tamil at 320 px was already +28 px before) | AC7 | fixed: tighter header spacing ≤420 px; logo hidden ≤340 px in Tamil. 320/360/390 px all fit in EN/TA/both |
| Failure found: in vitest, Vite rewrote imported names inside the stringified page script | test harness | fixed at the root: functions are passed in as parameters, so the embedded code no longer depends on how the module was loaded |
| Regression: `npx vitest run`, qbank build + verify + test-stems, CA archive build + verify + test.mjs, `tsc --noEmit` | impact map (shared render.mjs) | 26 files / 247 tests pass; all builds clean |

## Public current-affairs archive (2026-11-18)
| Test | Maps to | Result |
|---|---|---|
| `scripts/ca-archive/test.mjs` (8 cases, fixture) | AC1 publication gate, AC2 explanation gate, AC3 stable URLs on later approval, AC4 day-page rendering, AC6 own stylesheet | 8/8 pass |
| `scripts/ca-archive/verify.mjs` on live dump | AC1, AC2, AC7 (canonical, one h1, links, sitemap) | pass — 3,887 pages, 5,427 explanation + 850 unpublished-note probes |
| `src/__tests__/caArchiveSections.test.ts` | AC4 labels/echo/bullets match the app | 5/5 pass |
| Regression: PYQ `build.mjs` + `verify.mjs` + `test-stems.mjs` | AC6 | pass, 0 stem failures |
| Regression: `npx vitest run` | AC6 | 220/221; `roles.test.ts > passwordStrength` fails — pre-existing, unrelated |
| `server` `tsc --noEmit` | unlock endpoint | clean |

Failures found and fixed:
- verify flagged 114 "leaks" on live data — all false positives: the same fact is public through another row (a story repeated across days, a monthly question on an unapproved day's news, two questions sharing an opening). verify now skips probes found in any public row's text.
- verify stripped `<…>` over concatenated raw text, so a stray `<` in one row and `>` in another erased everything between → strip per row.
- verify assumed the English excerpt length for Tamil; renderer cuts Tamil at 240 → verify now uses the same.
- shareMeta test: new `/current-affairs/*` route added to the default-preview allow-list (static pages carry their own OG tags).

Not covered by automated tests: the unlock endpoint's DB path (route handlers have no test harness here) — checked by typecheck + live curl after deploy.

## roles / passwordStrength (2026-11-24)
- Long-failing `roles.test.ts > passwordStrength`: the TEST was stale. f3a0f01 raised the floor to 8 chars (server passwordPolicy MIN_LENGTH=8, Register form) and moved meter thresholds 6/10 → 8/12; the test kept the old ones. Updated with boundary cases (7 → 0, 8 → 1, 11 → 3, 12 → 4). Full suite 231/231 (PowerShell).

## web-light-only (2026-11-24)
- Full vitest on a clean HEAD worktree + this change: 230/231, only pre-existing `roles.test.ts > passwordStrength` fails; tsc clean. (Correction: the "all suites fail to load" errors — `reading 'on'` / `No test suite found` — come from running vitest under Git Bash in the agent shell, not from WIP; run tests from PowerShell.)

## web-shell (2026-11-24)
| Test | Maps to | Result |
|---|---|---|
| `src/__tests__/webShell.test.ts` (4) | AC1/AC2 `IS_WEB` web vs native + dev override; AC1 footer link row; AC6 answer-key footer unchanged | 4/4 pass |
| Playwright screenshots via temp `_preview.html` harness: web 1280, web 320 EN, web 320 TA, native 1280 | AC1, AC2, AC5 | web shows text nav + footer; native identical to before (icons, no footer); scrollWidth = viewport at 320 EN/TA |
| `tsc --noEmit` | — | clean (caught a `landing/` vs `Landing/` import case bug that would break the Linux build) |
| Regression: `npx vitest run` | answer-key pages, all | 228/229; `roles.test.ts > passwordStrength` fails — pre-existing (fails with these changes stashed) |
- Not checked: a real signed-in session (shell routes are auth-gated; local DB env is dead) — harness renders AppLayout with an empty body instead.

## web-page-kit (2026-11-24)
| Test | Maps to | Result |
|---|---|---|
| `src/__tests__/webPageKit.test.ts` (5) | AC1 PageGrid web/native + no empty aside, AC3 Crumbs a11y + native null, SectionBlock native plain, AC2 primitives' native classes unchanged | 5/5 pass |
| Playwright on kit demo harness: web 1280, web 390, native 390, web 320 TA | AC4 2-col ≥1024 / stacked below; native list-led look intact | pass; no horizontal scroll |
| Regression: `npx vitest run` | all | first run: AC2 kit test flaked (timed out re-importing `motion` after `vi.resetModules()` under the parallel suite) — d72aaef was pushed with it red by mistake. Fixed: primitives imported once at file top. Two full runs after: only the pre-existing `roles.test.ts > passwordStrength` failure |

## web-pages-home (2026-11-24)
| Test | Maps to | Result |
|---|---|---|
| Playwright via `_preview.html` (TestArenaPage in AppLayout, no backend): web 1280, web 390, native 390, web 320 TA | shared AC: web layout, native unchanged, no h-scroll | web: eyebrow greeting, 3-col cards, Keep going in sidebar; native identical (cards at foot); scrollWidth = viewport |
| `webPageKit.test.ts` AC2 updated for SectionHeader `web:px-0` | native classes unchanged | pass |
- Not checked: SDUI slots, CA carousel, tour spotlight on `data-tour="progress"` in the sidebar, credit wall — need a signed-in session + backend.

## web-pages-practice (2026-11-24)
| Test | Maps to | Result |
|---|---|---|
| Playwright via `_preview.html`: PYQ chooser web 1280 + native 390/1280, SubjectPractice web 1280, Aptitude web 320 TA, Daily web 1280 | shared AC | web: crumbs (Home › section) replace back link + badge, 3-col tiles, footer pinned to bottom on short pages; native: back link + centered badge unchanged, canvas below content unchanged; no h-scroll |
| `tsc --noEmit` | — | clean |
- Not checked: data-filled states, free-gate lock chips, CreditConfirmPopup (need backend + session). In-page step back buttons (Aptitude, PyqAptitude, SubjectPractice, Thirukural) kept on web — they step internal state, not history.

## web-pages-wide (groups 6–8, 2026-11-24)
| Test | Maps to | Result |
|---|---|---|
| Playwright via `_preview.html`: TestSeries web 1280 + native 390, Insights web 1280 | shared AC | web container aligns with header/footer at 6xl; native unchanged; no h-scroll |
- Not checked: these pages WITH data (paper lists, analytics charts, materials grid at 6xl) — need backend + session.

## web-pages-auth (2026-11-24)
| Test | Maps to | Result |
|---|---|---|
| Playwright `/login`: web 1280, native 1280, web 320 | shared AC | web: site header + footer around the split hero/form; native identical (corner controls, full-height split); no h-scroll |
| Regression: AppLayout footer after the SiteFooter move | web-shell AC1 | same footer rendered (PYQ + home shots unchanged) |
- Not checked: Google sign-in button, device-limit modal, WhatsApp check on Register (need backend).

## web-pages-admin (2026-11-24)
- Token swap only (AdminQuestions correct-option colours); `tsc` clean, vitest regression clean. Not visually checked (admin-only, needs an admin session).

## Signed-in local check (2026-11-24) — local build proxied to the LIVE API, real student account
| Page | Result |
|---|---|
| Dashboard (TA, dark, 1536) | real data: kural, G1-retired notice, G2 offer strip, practice cards, Keep going sidebar. Tour anchors mock/practice/progress/credits/lang all present + sized. No console errors. No h-scroll. |
| **Found + fixed:** Tamil desktop nav wrapped to 2 lines and then (nowrap) clipped Profile | web nav now uses short labels, one line, name label hidden ≥lg on web (Profile tab covers it), tighter padding; fits exactly at 1536 (708/708). <1200px Tamil: nav scrolls sideways (safe-center) instead of wrapping. |
| Subject practice, Test Series (2-col papers, premium locks), Insights, Materials (4-col) | correct at 6xl |
| `?native` dashboard + test series | unchanged vs before |
| Pre-existing, not ours: Group II/IIA offer sheet squeezes its Tamil card text into a narrow column — identical in `?native`. |
- Not checked here: phone width with real data (window resize unavailable in this browser; 320/390 covered by the earlier Playwright shots).

## fix(offer-cards) — Group II/IIA offer sheet squeeze (2026-11-24)
- Root cause: purchase cards switched to side-by-side on the VIEWPORT `sm:` breakpoint; inside the 576px offer sheet / upsell popup on a desktop the price+coupon column kept its width and crushed the text column (Tamil worst).
- Fix: `wide:` variant = `@container (min-width: 40rem)`; card root `[container-type:inline-size]`; every `sm:` in RankBooster/TargetG2/Vettri/Premium cards → `wide:`.
| Check (signed-in, local build → live API, Tamil dark 1536) | Result |
|---|---|
| /test-series offer sheet | card stacks, perks/bonus full width, price + coupon + full-width buy button |
| /profile Rank Booster card (736px) | still side by side (row) — unchanged |
| tsc / vitest | clean / only pre-existing roles failure |

## v2 web-look-revert (2026-11-24)
| Check | Result |
|---|---|
| Signed-in local (TA dark 1536) dashboard | app look back: plain greeting, unboxed lists, app GridCards; structure kept (header/footer/sidebar). |
| Header nav with icons (app look) | did NOT fit Tamil: 864px needed / 710px available → icons hidden on web only, app colours/weights kept → 710/710 |
| webPageKit.test (SectionBlock case removed with the component) | pass |

## v2 web-menu (2026-11-24) — signed-in local, 400px same-origin iframes (web vs `?native`)
| AC | Result |
|---|---|
| web <lg: no bottom tab bar, menu button present; native keeps tab bar, no menu button | pass |
| drawer: focus on close button, body scroll locked, links = real hrefs (/test-arena /test-series /revision /materials /insights /profile) | pass |
| following a link navigates + closes + restores scroll; Esc closes; focus returns to the menu button | pass |
| no horizontal scroll at 400px (scrollWidth 390) | pass |
| Tour: hidden target (lang button on phone web) now falls back to the centred card (0x0 rect treated as missing) | code change; not run through the tour |
- Note: a frozen tab after several HMR edits to AppLayout was a stale hot reload — a fresh tab loaded fine.

## v3 answer-key look (2026-11-24) — signed-in local, Tamil dark
| Check | Result |
|---|---|
| Dashboard 1536 | v1 look back; Keep going as answer-key SidebarBox (Revision, Insights, Question bank); nav 708/708 |
| /test-arena/pyq 1536 | crumbs + main + Practice sidebar (current section highlighted) |
| /test-arena/pyq at 400px (iframe) web vs `?native` | web: menu + crumbs, Practice sidebar stacked below the content, no h-scroll (390); native: back button, badge, bottom tabs, no aside |

## v2 web-links (2026-11-24) — signed-in local
| Check | Result |
|---|---|
| `webPageKit.test` "web-links": ListRow with `to` → `<a href>`; disabled / action-only → `<button>` | pass (6/6) |
| Dashboard: 20 real links (header nav, mock hero, practice cards, sidebar, footer) | pass |
| Clicking a link is SPA navigation (no reload); PYQ group cards + group-2 section cards are links; empty section stays a disabled button | pass |
| `?native` dashboard | visually unchanged (links render the same classes) |
- Web: route cross-fade and press-scale off (lib/motion.ts), no App.tsx edit.
- Not converted yet: step pickers (Subject practice, aptitude, Thirukkural) — they become links with feature 4's URL steps; back buttons → crumbs (feature 4).

## v2 web-crumbs + URL steps (2026-11-24) — signed-in local, Tamil
| Check | Result |
|---|---|
| Subject practice: pick subject → topic → URL `?subject=&topic=`; crumbs Home › Subject practice › Physics › topic, every earlier level a link | pass |
| Browser back steps topic → subject → first step; back button hidden on web | pass |
| Deep link `?subject=Physics&topic=__all__` opens the type step with full crumbs | pass |
| Bad deep links: unknown subject → first step (params cleared, replace); unknown Thirukkural chapter → chapter step | found broken, fixed (validation added), re-checked pass |
| Thirukkural `?chapter=`, Current affairs `?month=` (crumbs + section crumb links back) | pass |
| Aptitude / PYQ aptitude `?type=`, Samacheer `?subject=&std=` | tsc only; not clicked through |
| Crumbs on Daily, Insights, MockTest, Profile, Revision, TestSeries, Vettri, Messages (back button web:hidden) | tsc only |
- Android: steps now live in the URL there too (user decision A) — the hardware back button steps back one level.

## v2 web-sheets-to-pages (2026-11-24) — signed-in local
| Check | Result |
|---|---|
| Dashboard CA card is a link → /test-arena/current-affairs, no sheet | pass |
| CA page (web): Daily CA test section inline (DailyCaSheet `inline`), sidebar boxes Current affairs (topic practice / CA questions) + Practice | pass |
| /test-series web: no offer pop-up, Group II/IIA card inline above the papers | pass |
| /test-series `?native`: offer sheet still auto-opens | pass |
| No render loop on the CA page (0 DOM mutations in 3s) | pass |
- Kept as dialogs by decision: upsell popup (user), Thirukkural reference modal (a /thirukural page would need an App.tsx route; App.tsx carries someone else's WIP).

## seo-index-gaps (2026-11-30)
- vitest 231/231 (PowerShell), `tsc` clean, `vite build` ok; dist sitemap parses (26 URLs); dist/target-group-2/english + dist/target-group-2-tamil carry the static canonical.
- Live: https/http www -> 301 apex with path kept; apex pages 200; app host + /api/health send X-Robots-Tag noindex, follow; nginx -t ok.

## home-ca-carousel (2026-12-01)
- `scripts/ca-archive/test.mjs`: 9/9, with the new "home strip" test covering published days only, newest first, links resolve, and an approved day appearing.
- `verify.mjs`: a new check that every strip link is a built page. Real data (fresh prod export) gives no problems.
- `scripts/qbank` build + verify on local data: no problems.
- Local browser (`serve.mjs`, which now emulates SSI): 11 cards, arrows scroll the track, Log in -> /app in the header and hero, the SSI marker is fully replaced. At 390px: no horizontal page scroll, header Log in visible.
- vitest 231/231; tsc clean.

## practice-pages + seo-auth-links (2026-12-01)
- server vitest 78/78, including the new practice.test.ts (topicFile: existing slug resolves; traversal, bad slugs, non-strings -> null). App vitest 231/231; tsc clean (app + server).
- Local browser (Vite dev, mocked session/API):
  - Signed out: the gate shows and no question text is in the page.
  - Signed in: 10 questions, 4 match tables. Answering 7 right, 2 wrong and 1 blank warns about the blank, then scores 7/10 with 10 explanations, inputs locked.
  - Notes page: Download is hidden until signed in, then fetches with Bearer and saves TNPSCMentors-ambedkar-notes.pdf.
- qbank rebuild: no `?from=` in any question page; verify: no problems. CA test.mjs 9/9.

## seo-recovery-p2 (2026-12-01)
- qbank build + verify: no problems. The explanation-published check found 445 of 3,115 probed; 16 didn't match verbatim (prose() turns "(1) …" lines into lists). The tolerance is 10%, so a re-gate fails it.
- Spot checks: no exp-locked, index,follow on a question page; noindex,follow on page-2; no page-2 URLs in the sitemap; 87 paper-suffixed titles. The CTA reads "Practise as timed tests, free".
- Browser (serve.mjs): the explanation and why-list show; EN mode hides Tamil, TA mode hides English, both shows both; 0 long dashes in the explanation block.
- CA test.mjs 9/9 (shared chrome).


## practice-pages: attempts saved (2026-12-01)
- server vitest 80/80 (new: gradePractice scores right/wrong/unanswered; ignores padded, invalid, non-object answers). tsc clean.
- Page scripts parse (5). Prod insert of the exact row dry-run in a rolled-back transaction: OK.
- Local DB env is dead (Cloud), so the end-to-end save was checked live after deploy.

## practice-pages: Bhagat Singh (2026-12-03)
- Parser: 17/17 answers match the docx's own answer key; Ambedkar re-parse identical to the committed JSON (regression).
- Build leak check widened to stems (EN+TA) + explanations; passes for both topics. server vitest 89/89.
