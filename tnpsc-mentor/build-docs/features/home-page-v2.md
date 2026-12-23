# Home page v2 + admin "Site pages" (2026-12-08). Part A APPROVED + BUILT 2026-12-23; Part B not started

## As built (Part A, 2026-12-23)
- Followed the user's mockup (artifact GH6fTmW2...): deep-purple hero band ("Your one-stop TNPSC preparation" + SEO sub-line inside the H1), stats strip, Start practising boxes (papers, subjects, free guest test, CA), CA SSI strip, papers by exam, subjects, Who we are, timed-mock promo, app features, FAQ, column footer.
- **Sidebar on the LEFT** (user, 2026-12-23) on every archive page AND the SPA PageGrid. DOM order unchanged (content first), so phones and screen readers still get content first.
- Header: `<details>` dropdowns (Past papers, Subjects, Answer keys) + plain links (Current affairs, Mock tests); phone gets one Menu button with the same lists. One open at a time, Esc/outside click closes (NAV_SCRIPT).
- Dropped: the banner image (showed a stale 5,273 count), the sidebar group tabs + bar chart from the mockup (sidebar keeps counts), Part B.
- Cost: average archive page 47 -> 62 kB HTML (menus + footer links), ~1-2 kB after gzip.

## Purpose
- `/` today is the PYQ archive hub: one long page of papers and subjects. It does not say who we are, what the app does, or where Current Affairs, answer keys, notifications, practice pages and plans live. A first-time visitor (often a layperson parent or student) has to guess.
- Admins cannot see which public pages exist. The sitemaps hold 9,592 URLs, but no screen lists them.

## Part A: the home page (`/`, static, built by scripts/qbank)
Same URL, same nginx `location = /`, same SSI CA strip. Only the hub body and the shared header change.

Sections, top to bottom (each with an `id` so the header can jump to it):
1. **Hero**: "TNPSC Mentors: free TNPSC preparation in Tamil and English". 1 sentence on who we are, 3 stats (questions, papers, CA days), buttons: Start free / Log in.
2. **"What are you looking for?"**: a grid of 8 large boxes, one per section, each with an icon, one line, and a count. One click = the listing page.
   - Previous year papers -> `/questions/past-papers/` (all papers, grouped Group 1 / 2 / 4 by year)
   - Subject-wise questions -> `#subjects`
   - Current affairs -> `/current-affairs/`
   - Answer keys -> the answer-key hubs
   - Exam notifications -> `/group-4-notification-2026` (and future ones)
   - Practice topics + notes PDF -> practice pages
   - Search a question -> `/questions/search/`
   - Mock tests and test series (app) -> `/app`
3. **Previous year papers**: Group 1 / Group 2-2A / Group 4 tabs-as-links; each lists its papers by year (existing `paperSections()`), plus "See all papers".
4. **Today's current affairs**: the existing SSI strip.
5. **Subjects**: existing unit tiles.
6. **What you get in the app**: 6 short feature cards (timed mock tests, test series, CA tests, explanations, progress tracking, Tamil + English) and the plans on sale with prices pulled from the same source as the offer pages.
7. **Who we are**: 3-4 sentences, contact (email, WhatsApp/Telegram channel links), app download.
8. **FAQ**: existing FAQ (keeps FAQPage JSON-LD).
9. **Footer**: sitemap-style link columns (Papers, Current affairs, Answer keys, About/Policies).

**Header (shared by every archive page):** dropdown menus, built with `<details>/<summary>` (keyboard + screen-reader accessible with no JS, closes on outside click with 3 lines of JS):
- Papers ▾ (Group 1, Group 2/2A, Group 4, All papers) · Current affairs ▾ (Today, This month, All days) · Answer keys ▾ (each live key) · Practice ▾ · Search icon · Language · Log in · Free account.
- Phone: one "Menu" button opening the same lists as an accordion. No hover-only menus.

## Part B: admin "Site pages" (superadmin console tab, login + superadmin only)
- Server: `GET /api/superadmin/site-pages` (requireSuperadmin) reads the three sitemap files from disk on the VPS (`/var/www/tnpsc/sitemap.xml`, `/questions/sitemap.xml`, `/current-affairs/sitemap.xml`), parses `<loc>`/`<lastmod>`, groups by section (home/offers, papers, questions, subjects, CA days, CA questions, practice). Cached in memory 10 min.
- UI: new "Site pages" tab: counts per section at the top, then a searchable, paginated table (URL, section, last modified, open link). Export CSV.
- **Indexed status (phase 2, needs you):** Google is the only source of "is this page indexed". Requires adding a Google service account as a user on the Search Console property. Then the server pulls Search Analytics "pages with impressions in the last 90 days" (= known indexed) daily and marks each URL Indexed / Not seen. Per-URL Inspection API is capped at 2,000/day, so it is not used for all 9.6k.

## Impact map
- `scripts/qbank/render.mjs` `page()` header + `footer()`: every archive page (5,573 questions), the CA archive (`scripts/ca-archive/build.mjs` imports it) and practice pages (`scripts/practice/build.mjs`). All three must be rebuilt + deployed, or headers differ across the site.
- `scripts/qbank/build.mjs` hub block: home page only. Breaks if `paperSections()`/`unitTiles` are moved; keep them.
- `scripts/qbank/assets/archive.css`: new menu + box-grid styles; shared by all three archives.
- `scripts/qbank/verify.mjs`, `test-stems.mjs`: rerun; verify probes the hub.
- nginx: no change (`location = /` + SSI stay).
- SEO: title/H1 of `/` must keep "TNPSC previous year question papers" wording; it is the ranking query. Internal links to papers stay on the home page (more, not fewer).
- Server: new route in the superadmin router; reads files only, no DB, no migration.
- SPA: one new tab in `SuperAdminPage.tsx`. Android: superadmin is web-only in practice; no native change.

## Edge cases
- No JS: dropdowns still open (details/summary); every box is a plain link.
- Tamil: labels ~2x wider; menus wrap, test at 320 px in Tamil (see tamil-button-overflow).
- CA strip SSI missing: `ssi_silent_errors` already hides it; the CA box still links.
- Sitemap file missing/unparseable on the server: that section shows "unavailable", others still load; 500 never leaks paths.
- Admin endpoint: superadmin only; non-superadmin gets 403. URLs are public anyway, so no data-exposure risk.
- Prices on the home page must come from the live sale switches, or a withdrawn plan gets advertised. Shortcut if needed: link to plans, no prices.

## Acceptance criteria
- A1 `/` shows sections 1-9 in order; every box lands on a 200 page.
- A2 Header dropdowns open by click, Enter/Space and tap; Esc/outside click closes; works with JS off.
- A3 Phone 320 px, Tamil: no horizontal overflow, menu usable.
- A4 `/` title + H1 still contain "previous year question papers"; verify.mjs passes; Lighthouse a11y >= 95.
- A5 Header identical on a question page, a CA page and a practice page after rebuild.
- B1 Superadmin tab lists all sitemap URLs with counts that equal `<loc>` counts in the three files.
- B2 Search by text and filter by section work; CSV export has every row.
- B3 Non-superadmin gets 403 from the endpoint.
