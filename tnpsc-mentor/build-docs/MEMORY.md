# Project memory

Long-form history lives in Claude memory + `docs/`. This file records decisions for work tracked in `build-docs/`.

## Home page v2 (2026-12-23)
- User approved building the home page; "side columns on the left". Applied to every page with a sidebar (archive, CA, practice, SPA PageGrid) because the user earlier said "whole application". Phones still stack content first.
- H1 keeps "TNPSC previous year question papers" inside it (ranking query) as the gold sub-line.

## Guest practice (2026-12-08)
- User approved: logged-out visitors get **3 free tests of 20 questions**, PYQ banks only (pyq/pyq2/pyq4), web only; then sign-up.
- Why 20 not full papers: a free account gets 50 credits (= 50 questions); 3 full guest papers (600 Qs) would be a reason never to sign up.
- Soft limit by design: cookie `tm_guest` + DB counter + 15/day per hashed IP. Incognito resets it; it's a nudge, not security.
- Sets come from the archive build (`server/_qbank/guest-sets.json`: ids per paper and per subject × group), so guest sets always match the public pages.
- Signed-in visitors on the runner are sent to `/test-arena/pyq`, never the guest API.
- Shipped 2026-12-23. guest-sets.json is gitignored and is only written by the archive build, so the qbank archive must be rebuilt ON THE VPS after any bank change or the guest sets go stale. The qbank export needs STUDIO_PASSWORD = DASHBOARD_PASSWORD in /opt/supabase-tnpsc/supabase/docker/.env.
- Home page v2 (PLAN.md top section) is NOT built. User 2026-12-23: "there is no homepage in the application". Treat as on hold.

## Web light-only (2026-11-24)
- User: "remove dark screen keep on white". Web is always light: `themeStore.resolve()` returns light when IS_WEB; index.html pre-paint script applies dark only inside the Capacitor app; theme toggles hidden on web (header, menu, auth, landing pages). Android keeps its light/dark/system choice. Supersedes the v1 "dark mode kept on web" decision.

## Web = Answer Key page look (2026-11-24, v3)
- Reference for the web look is `/tnpsc-group-1-answer-key-2026` (user chose it over the /group-1 landing). Android keeps the app look. v2 look revert undone.
- Sidebar boxes use `SidebarBox` (Site/PageKit.tsx) — same classes as AnswerKeySidebarBox but router `Link`s.

## Web app as web pages v2 (2026-11-24) — look part superseded by v3
- User: revert the v1 archive LOOK on web (keep the app's visual design); convert STRUCTURE to web pages — phone menu instead of bottom tabs, sheets → pages, buttons → real links, back buttons → breadcrumbs. Reverses v1 "Both" reference + "phone web keeps tabs".

## Website look for web pages (2026-11-24, deployed 3d183ba)
- User: reference = archive AND landing pages; web only (Android keeps native chrome); all 54 pages incl. admin.
- Switch = runtime `Capacitor.isNativePlatform()` → `html.is-web` + Tailwind `web:` variant (one bundle/OTA for both).
- Tokens already shared with `render.mjs`; work is layout. Footer = `AnswerKeyFooter` from `AnswerKeyChrome.tsx`.
- Web reverses the "de-cardify" premium-redesign rule; native keeps it.
- User approved my recommendations: phone-width web KEEPS the bottom tab bar; dark mode toggle kept on web; admin consoles get shell + tokens only (tables stay tables).
- No separate SiteHeader/siteNav.ts: AppLayout's header is web-styled with `web:` classes; `AnswerKeyFooter` reused with a `links` row. Avoids duplicating credits/bell/preview logic.
- Web desktop nav uses the SHORT tab labels (Tamil long labels wrap); the name label is hidden ≥lg on web. <1200px Tamil scrolls the nav sideways.
- Purchase cards (RankBooster/TargetG2/Vettri/Premium) use the `wide:` container variant, never viewport `sm:` — they render in pages AND in the narrow offer sheet / upsell popup.
- Folder is `components/Landing/` (capital L) in git — Windows hides wrong-case imports; tsc catches them.

## Public current-affairs archive (2026-11-18)
- Tree at apex `/current-affairs/` — `/questions/current-affairs/` is the PYQ subject page, SPA CA hub is `/test-arena/current-affairs`.
- Public only if the `materials` publish row is active (30 of 135 pushed days are unapproved).
- Unlock endpoint picks the table by id shape (UUID → questions, integer → ca_daily_questions); no source param needed.
- Monthly compilation not published (duplicates day items; stays the in-app PDF).
- User chose: daily + monthly-bank questions public; MANUAL rebuild (I recommended hourly cron — hidden issues stay public until a rebuild); qbank WIP reviewed + committed first (dcbe5b4).
- Question slugs assigned over ALL exported rows in created_at order, so approving a day later never moves an existing URL.
- Section names/echo logic duplicated in scripts/ca-archive/sections.mjs (caMagazine.ts can't load outside Vite); a vitest parity test guards drift.
- Lock card text changed from "free on every previous-year question" → "free on every question here" (shared by both archives).

## Indexing gaps closed (2026-11-30)
- User asked to index "the whole application". Decided (user picked): login-gated routes can't rank (Google sees the login screen) and app.tnpscmentors.in is a duplicate of tnpscmentors.in, so only PUBLIC pages are indexed; tnpscmentors.in is the one indexable host.
- www.tnpscmentors.in 301s to the apex (live conf edited on-box; backup /root/tnpsc.conf.bak-20261130-190115-www-index). Repo deploy/nginx-tnpsc.conf still holds someone's uncommitted WIP with the same intent — not committed by us.
- app host: X-Robots-Tag noindex, follow; NO Disallow robots (a disallowed URL can't show its noindex).
- Sitemap: only offers on sale. Group 1 offer pages excluded while group1_archived=true; add them back if Group 1 reopens.
- Open: submit sitemaps in Search Console (user's Google account). Bigger lever if wanted later: public, logged-out catalogue pages for Test Arena/PYQ/practice (needs a plan).

## Home CA carousel + auto rebuild (2026-12-01)
- `/` stays the question-archive hub (keeps its ranking). The CA carousel is an nginx SSI include of `/current-affairs/_home-strip.html`, so a CA rebuild refreshes the home page without rebuilding the 5,573-page question archive. The fragment location is `internal`.
- Cards are text only (date, counts, 3 headlines). The app's day thumbnails are newspaper images, so they are not published openly.
- "Log in" -> `/app`: signed in -> /test-arena, otherwise -> /login (`/login` itself has no signed-in redirect).
- CA rebuild is automatic: root cron `*/10` runs `rebuild.sh --if-changed` (md5 of the export vs `server/_ca/.built.md5`, plus a flock). This reverses the 2026-11-18 "manual rebuild" choice; the user asked for it 2026-12-01. Superadmin approval is still the publication gate.

## Practice pages + Search Console findings (2026-12-01)
- Practice topics are static pages plus a login-gated API (see features/practice-pages.md). The user wants login to attempt or download.
- No long dashes (— or –) on these pages; the user asked for this on 2026-12-01. The importer normalises them.
- Search Console 2026-12-01: 9.16K not indexed.
  - 2,203 were /login?from= and /register?from= links. Fixed: bare links, robots.txt allows them, nginx sends noindex.
  - 489 www alternates: fixed by the 2026-11-30 www 301.
  - 3,999 "crawled, not indexed" are thin question pages (the explanation is gated), so that needs a content decision.
  - 3,712 "discovered" are mostly the new CA pages and need time.
- 2026-12-01 decision (user, "start with the fix"): PYQ archive explanations are PUBLIC; sign-up now sells timed tests and tracking. The CA archive keeps its gate for now (untouched). The /api/questions/archive-explanation endpoint stays for CA.


## Question keyword search (2026-12-02)
- User: public archive search for everyone; in-app search for admins only. Match question + all options + year + exam. PYQ only, no CA.
- Wrong options also match a keyword, so stem/answer hits rank above option-only hits (my mitigation, flagged to user).
- Public index is ONE bilingual file (not per-language): 866 KB gzip measured, removes language guessing. Header gets a search icon, not a box (no room).
- Admin search uses the service-role client behind requireAdmin (students have no SELECT on correct_answer) and includes hidden rows.
