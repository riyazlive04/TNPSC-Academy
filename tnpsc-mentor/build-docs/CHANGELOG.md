# Changelog

## 2026-12-23 (b)
- feat(home-page): new home page at / from the approved mockup; header dropdown menus + phone Menu and a column footer on every static page (archive, CA, practice); side column moved to the LEFT site-wide (static pages + SPA PageGrid).

## 2026-12-23
- feat(guest-practice): logged-out visitors get 3 free 20-question PYQ tests (pyq/pyq2/pyq4 only) from paper and subject pages via /questions/practise/?set=, then a sign-up panel. API /api/guest/{status,quiz,grade} on app.tnpscmentors.in; HMAC attempt token; 15/day per hashed IP. LIVE (277f07f).
- feat(install-banner): web-only "Install the app" strip linking to Google Play (hidden in the native app, on iOS and on test screens; dismiss lasts 14 days). LIVE (00e8a78).
- fix(nginx): repo conf now matches live: www 301s to apex; app host drops the Disallow-all robots.txt so its X-Robots-Tag noindex can be read. Live conf already had this, so no on-box edit was needed (6de7940).

## 2026-12-02
- feat(question-search): admin-only in-app PYQ search at /admin/question-search (nav tab "Search"). GET /api/admin/questions/search reads all three PYQ banks incl. hidden rows (service role behind requireAdmin), pages past the 1,000-row cap for exact per-year counts, ranks, returns full rows for the top 200. Rows reuse the bank list's edit / show-hide / delete controls (AdminQuestionRow moved to components/Admin).
- feat(question-search): keyword search for the public PYQ archive. `/questions/search/?q=` (noindex) lists every matching question with its exam and year, grouped by year with per-year counts; matches the question and all options in both languages, plus exam ("group 2", "vao") and year filters. Search icon in every static page header, search box on the home page. One bilingual `search-index.json` (3.5 MB, ~870 KB gzip) fetched only on the search page.

## 2026-12-01
- feat(seo-recovery-p2): question pages show the full explanation publicly (+ why each wrong option is wrong), wired to the EN/TA switch. Listing pages 2+ and the 3 questions with no explanation are noindex,follow and out of the sitemap (5,855 -> 5,349 URLs). Generic duplicate stems get "(TNPSC <paper> <year>)" in the title (87 pages). All "explanations free with an account" copy was rewritten to sell timed tests and tracking. verify.mjs now checks that explanations ARE published.
- feat(practice-pages): notes-only topics; /notespdf-delimitation (34 slides, 10 MB).
- feat(practice-pages): Bhagat Singh topic (/practicemcq-bhagat-singh 17 Qs, /notespdf-bhagat-singh 23 pages 9.4 MB); importer reads the second docx layout.
- feat(practice-pages): quiz attempts on /practicemcq-<slug> are saved as completed test_sessions (history, Insights, streak) via POST /api/practice/:slug/submit; Tamil title spelled as in the notes.
- feat(practice-pages): /practicemcq-ambedkar quiz + /notespdf-ambedkar notes, login-gated through /api/practice (questions and PDF never in the public HTML); importer + page builder for future topics.
- fix(seo-auth-links): archive login/register links are bare (?from= added on click), so Google no longer sees ~2,200 unique /login?from= and /register?from= URLs; robots.txt now allows /login and /register so the nginx noindex header can drop the indexed ones. Long dashes removed from the shared page chrome.
- feat(home-ca-carousel): home page `/` gets a current-affairs carousel (latest 10 public days, SSI-included from the CA build's `_home-strip.html`); "Log in" (-> /app) in every static page header + hub hero; web app logo -> `/`; `rebuild.sh --if-changed` + 10-min root cron so approved CA days go live on their own.

## 2026-11-30
- feat(seo-index-gaps): sitemap adds the Target Group 2 English/Tamil offer pages (Group 1 left out: retired); their slash aliases now carry a static canonical to the dash URL. Live nginx (on-box): www -> apex 301 on :80 and :443, `X-Robots-Tag: noindex, follow` on app.tnpscmentors.in.

## 2026-11-24
- fix(roles-tests): passwordStrength test updated to the 8/12-char policy (code was right, test stale); suite fully green.
- feat(web-light-only): website always white — dark mode + theme toggles removed on web only; Android unchanged.
- feat(web-sheets-to-pages): web — dashboard CA card links to the CA page, which hosts the daily CA papers inline + a CA sidebar; Group II/IIA offer shows as inline cards (no pop-up). Android keeps its sheets.
- feat(web-crumbs): picker steps in the URL on both platforms (`useUrlParam`; Subject practice, Thirukkural, Aptitude, PYQ aptitude, Samacheer, Current affairs months) with validated deep links; link breadcrumbs replace back buttons on web (9 pages + PickerPage `trail`).
- feat(web-links): navigation renders real links (ListRow/ChoiceCard/GridCard `to` via shared `Tap`, header, dashboard, PYQ pickers, Profile rows, result/revision/insights CTAs); no route fade or press-scale on web. Uncommitted.
- feat(web-sidebar): answer-key sidebar boxes — dashboard Keep going + Practice sidebar on picker/practice pages (uncommitted, on hold).
- revert(web-look-revert): user 2026-11-24 — web follows the Group 1 Answer Key 2026 page (v1 website look restored); Android keeps the app look. Uncommitted, on hold.
- feat(web-menu): phone/tablet-width web gets a site menu drawer (links, language, theme) instead of the app bottom tab bar; tour skips the spotlight for hidden targets.
- feat(web-look-revert): web keeps the app's visual design (v1 archive styling removed from primitives, greeting, badges, header); structure kept. SectionBlock + WEB_EYEBROW deleted.
- feat(web-shell): browser-only website chrome — `html.is-web` + Tailwind `web:` variant, archive-style text nav, site footer with archive links; Android unchanged.
- feat(web-page-kit): PageGrid / Crumbs / SectionBlock + web variants on List, ListRow, SectionHeader, ChoiceGrid/Card, StatStrip.
- feat(web-home): dashboard on web — PageGrid, archive hero greeting, 3-col practice cards, Keep going in the sidebar.
- feat(web-practice): PickerPage on the kit (crumbs replace back link + badge on web) → PYQ/aptitude/samacheer/history/CA pickers; SubjectPractice + Thirukural on PageGrid; Daily widened; footer pinned to bottom on web.
- feat(web-pages-wide): Materials, Insights, TestSeries, Bookmarks widen to the website width on web.
- feat(web-auth): sign-in pages get the website header + footer on web; footer moved to shared SiteFooter.
- feat(web-admin): AdminQuestions correct-option colours on the theme token (dark-mode fix); admin consoles otherwise get the shell only.
- fix(web-shell): Tamil desktop nav kept on one line (found in the signed-in check) (3d183ba).
- deploy: 3d183ba live via deploy.sh (box was clean at 13de6b7); live check — admin home, student preview dashboard (sidebar, footer, nav fits), /, /questions/, /current-affairs/ all 200. Rollback = redeploy 13de6b7.
- fix(offer-cards): purchase cards lay out by their own width (container query), so the Group II/IIA offer sheet no longer squeezes its text on desktop.
- deploy: 429373f live (offer-card fix); live check — student-preview /test-series sheet stacks correctly, @container CSS served.
- skipped web-pages-public: landing/answer-key pages already website-style.

## 2026-11-18
- feat(qbank): committed reviewed WIP — self-hosted figures, explanation opening published, install bar, log-step pager (dcbe5b4).
- feat(ca-archive): public current-affairs archive at /current-affairs/ — day, month, topic and question pages; unlock endpoint covers CA questions; nav/footer link from the PYQ archive; nginx block; deploy.sh exclude; robots sitemap entry.
- deploy: server + SPA via deploy.sh; live nginx `location /current-affairs/` added in place (backup /root/tnpsc.conf.bak-20261118-134128); CA archive built on the box (3,887 pages, verify clean); PYQ archive rebuilt on the box (6,187 pages) to carry the nav link — its verify flagged 1 false positive (another question's stem), checked by hand.
