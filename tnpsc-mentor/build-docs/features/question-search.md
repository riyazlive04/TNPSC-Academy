# Feature: Keyword search on the question archive (2026-12-02) — public archive LIVE 2026-12-02 (8c3e124, built on the VPS); admin in-app search LIVE on web 2026-12-02 (b37e03a, deploy.sh); Android app needs an OTA bundle

## Purpose
A student types a keyword ("Vaikom", "Article 356", "வைக்கம்") on any archive page and gets a list of every matching previous-year question with its exam and year, plus a per-year count ("2019 ×2, 2022 ×1"), so they can see how often a topic is asked and open each question.

## User decisions (2026-12-02)
- Public archive for everyone; in-app search for ADMINS only (no learner in-app search).
- Match against question + all options + year + exam name (e.g. "2019 group 2 vaikom").
- PYQ only (pyq, pyq2, pyq4); CA not searchable for now.

## Architecture — public archive
- **Index (build time):** `scripts/qbank/build.mjs` writes `/questions/search-en.json` and `/questions/search-ta.json`, one entry per published question: `[path, examLabel, year, stem, optA..optE, answerLetter]`. Built from the same rows and slugs as the pages, so no link in the results can 404. Measured: stems + year alone = 560 KB gzip for both languages; with options expect about 1.1 MB, split into two files of roughly 550 KB, fetched only on the search page.
- **Ranking:** every query word must match somewhere (stem, options, exam label or year). Hits in the stem or the correct answer rank above hits only in a wrong option, because wrong options match too (e.g. "Nehru" is a distractor in many questions).
- **Search page:** `/questions/search/?q=<keyword>` built by `render.mjs` with the normal header and footer. `noindex,follow`, not in the sitemap.
- **Search box:** in the archive header (`site-head`, render.mjs) on every page. It is a plain GET `<form action="/questions/search/">`, so it works without JS (the page itself needs JS for results).
- **Client script (inline, small):** reads `q`, picks the Tamil index if the query has Tamil letters, else English; fetches it once (browser-cached); matches every word of the query (case-insensitive, AND) against stem + answer; renders results newest year first, grouped by year with counts; each result links to its question page. Caps the list at 200 with a "refine your search" note.
- No server/API/DB change for the public side. Index refreshes with every archive rebuild.

## Architecture — admin in-app search
- **Server:** `GET /api/admin/questions/search?q=&limit=` in `server/src/routes/admin.ts`, behind the existing admin guard. Query `questions` where `category in ('pyq','pyq2','pyq4')`, active or not (admins need hidden rows too), each query word `ILIKE` against stem + options (EN + TA), exam (`category`/`group_type`) and `year`. Words escaped for `%`/`_`, length 2–100, max 10 words, limit ≤ 200. Uses the request's Supabase client (RLS) like the other admin routes; ~6k rows, no index needed.
- **SPA:** admin page `/admin/question-search` (lazy route + link in the admin nav): search box, result count, list grouped by year with per-year counts, each row shows exam + year + stem + options with the answer marked, plus an "Edit" link to the existing admin question editor.

## Impact map
- `scripts/qbank/build.mjs`: emit the 2 index files + the search page. Risk: build time/size grow slightly.
- `scripts/qbank/render.mjs`: header search box (every page) + search page template. Risk: header layout on phones (320 px, Tamil).
- `scripts/qbank/verify.mjs`: new checks (index exists, every path in it is a built page, search page is noindex). Risk: none to prod.
- Allow-list (`pyq`, `pyq2`, `pyq4`): the index uses the same filtered rows, so paid banks cannot leak through search.
- Deploy: VPS on-box build (memory: public-question-archive). No nginx change (`try_files $uri $uri/index.html` serves the page and JSON).
- `server/src/routes/admin.ts`: new search route. Risk: unescaped wildcard / slow query; admin guard must apply.
- `src/App.tsx` + admin nav + new `src/pages/AdminQuestionSearchPage.tsx`. Risk: route must sit behind ProtectedRoute admin; web + Android (admin uses OTA bundle).
- Not touched: DB schema, learner screens, CA archive.

## Edge cases and failure modes
- Empty / 1-char query: show the hint, no fetch.
- No matches: "No questions found for X", plus links to subjects.
- Index fetch fails (offline): error message with retry; page still shows header.
- HTML in query: results rendered with `textContent`, never `innerHTML` with user text (XSS).
- Very common word ("the"): capped at 200 results.
- Tamil query on a Group 2 2013–2018 question that has no Tamil text: not found in the TA index (known data gap: 2,292 rows have no Tamil). English search still finds it.
- Repeated questions are rare (42 cross-paper repeats), so "years" means the years of the matching questions, not "this exact question was asked N times".

## Acceptance criteria
1. Header search box on hub, paper, subject, topic and question pages; submitting goes to `/questions/search/?q=`.
2. A known keyword returns every published question containing it, each showing exam label + year and linking to a live page.
3. Results are grouped by year, newest first, with a per-year count summary at the top.
4. Tamil query searches Tamil stems; English query searches English stems; multi-word = all words must match.
5. Questions outside pyq/pyq2/pyq4 never appear.
6. Search page is noindex and not in the sitemap.
7. Works and reads well at 320 px in both languages; keyboard and screen-reader usable (labelled input, result count announced via `aria-live`).
8. Index is fetched only on the search page, never on ordinary page loads.
9. "2019 group 2" style queries narrow by year and exam.
10. Admin: `/admin/question-search` returns the same matches (including inactive rows, marked "hidden"); non-admins get 403 from the API and cannot open the route.

## As built: public archive (2026-12-02)
- One bilingual index `/questions/search-index.json` instead of two per-language files: 866 KB gzip measured, and it means no language guessing and mixed queries work. Format `{years, q:[[path, exam, year, stemEn, stemTa, optsEn[], optsTa[], answerIdx]]}`.
- Header has a search ICON linking to `/questions/search/`, not a full box: the header already holds nav, language switch and two buttons. The full box is on the home page (under the hero) and on the search page.
- `scripts/qbank/search.mjs` holds the pure functions; render.mjs embeds them via `toString()` and passes them into the page script as parameters.
- Known data limit: English spellings vary ("Vaikom" finds 3 questions, "வைக்கம்" finds 8). No fuzzy matching; out of scope.
- Deployed 2026-12-02 on the VPS (fresh export, 5,573 questions, verify clean). Backup of the previous live tree: /root/questions.bak-20261202-234021. Live index is 1.38 MB gzip over the wire.

## As built: admin in-app search (2026-12-02)
- `server/src/lib/questionSearch.ts`: query parser and ranker (same rules as search.mjs; a 4-digit number from 2010 to 2035 counts as a year filter). Words are cut down to letters, marks and digits, so LIKE wildcards and PostgREST syntax can't get in.
- Route: light columns paged 1,000 at a time (up to 10,000) give exact counts and ranking; then `select *` for the top 200 ids. Service-role client because `authenticated` has no SELECT on correct_answer; `requireAdmin` is the gate.
- Page `/admin/question-search` (role admin), query in `?q=`. `AdminQuestionRow` was moved out of AdminQuestionsPage into components/Admin so both pages share edit / show-hide / delete.
- No DB migration.
- Deployed 2026-12-02 via deploy/deploy.sh (b37e03a). Live: anonymous call -> 401, route in server dist, page chunk served. Not checked live with a real admin login (needs the user). Android admins get it only after the next OTA bundle.
