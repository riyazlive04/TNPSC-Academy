# Practice topic pages (quiz + notes PDF)

Status: built 2026-12-01 (first topic: Dr. B. R. Ambedkar Part 1).

## Purpose
Public pages for TNPSC aspirants: a bilingual practice quiz and the topic's notes PDF.
Login (free account) is required to attempt the quiz and to download (user, 2026-12-01).

## Architecture
- `scripts/practice/import_topic.py`: quiz .docx + notes .pdf -> `server/content/practice/<slug>.json` (validated: 4 options, EN/TA answers agree, explanations) + `<slug>.pdf` (PNG slides re-saved as JPEG, 60 MB -> 7 MB) + first 3 slides as public WebP previews. Long dashes are normalised away.
- `scripts/practice/build.mjs`: `public/practicemcq-<slug>/index.html` and `public/notespdf-<slug>/index.html` in the archive chrome (render.mjs `page()`). Neither page contains a question, answer or the PDF.
- `server/src/routes/practice.ts`: `GET /api/practice/:slug/quiz` and `/:slug/notes.pdf`, both `requireAuth` + a per-user limit (60/h). Slug validated; unknown -> 404.
- The page gets a session the same way as the archive's explanation unlock: `POST /api/auth/refresh` with the cookie, then Bearer.
- After login, `?from=/practicemcq-<slug>` lands in the SPA; `StaticPageFallback` in App.tsx hands the path back to nginx.
- Quiz: answer, Submit (a second press is needed if any are unanswered), then score + right/wrong + explanation; Take it again.
- Attempts count in the app (2026-12-01): `POST /api/practice/:slug/submit` grades server-side from the topic JSON (`gradePractice`) and inserts a completed `test_sessions` row (category `practice`, subject = topic title) + `increment_activity` + first-test bonus, like the CA daily drill. No `test_answers` (they key on `questions.id`). Shows in Insights totals/trend and the streak. Free: no credit charge.

- Importer reads two docx layouts (2026-12-03): Ambedkar (per-language Answer + Explanation) and Bhagat Singh ("A." options two to a line, one shared Answer after the Tamil, exam-source line, no explanations, trailing answer key cross-checked). Optional `source` shown as a chip; explanation block and "explanations" copy only when the topic has them. Slides rendered at 1920 px wide whatever the deck's point size.
- Notes-only topics (2026-12-08): `--quiz` optional; no questions -> no /practicemcq page and no "Test yourself" link. First: Delimitation (34 slides, 10 MB).

## Edge cases
- Signed out / refresh fails -> login gate (also the no-JS view).
- API error -> a bilingual "could not load" message.
- Bad slug -> null path, 404. No path traversal (tested).
- Submit: padded/invalid answers ignored (tested); none answered -> 400, nothing recorded; token expired during a long sitting -> one refresh + retry; save failure shows a bilingual note, the score still shows.

## Acceptance
- Questions are absent from the public HTML (the build throws if an explanation leaks).
- A signed-in user can take the quiz and download the PDF; a signed-out user sees the login gate.
- Both URLs are in the sitemap.

## Adding a topic
Run `import_topic.py` (slug, docx, pdf, titles), then `node scripts/practice/build.mjs`, add the 2 URLs to `public/sitemap.xml`, commit, and deploy.
