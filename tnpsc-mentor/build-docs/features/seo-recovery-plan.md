# Search traffic recovery plan (2026-12-01)

Status: P2 a+b and title dedupe DONE 2026-12-01 (user: "start with the fix"); P2c, P3-P5 open; P1 is the user's.

## What happened (Search Console + server logs, 2026-12-01)
- 8-21 Oct: 2.07K clicks / 105K impressions. 24 Oct-6 Nov: 144 clicks / 3.96K impressions (-96%), across every page.
- The top earner (/tnpsc-group-1-answer-key-2026: 600 clicks) was last crawled on 20 Oct and is now "Crawled - currently not indexed". Archive pages slipped too (e.g. profit-and-loss: position 4.9 -> 16).
- Ruled out: manual actions and security issues (none); deploys (no commits 18-26 Oct, no VPS reflog entries); a Google update (the September spam update ended on 8 Oct, and there was no October core update); robots or blocking (Googlebot gets 200s; the bot-block applies only to db.).
- Most likely cause: Google's site-quality reassessment. On 6 Oct the site published 5,573 near-template question pages at once, with the explanation (the unique part) withheld. On top of that, ~2,200 junk /login?from= URLs were exposed. The pattern is a short trial ranking, then a site-wide pullback. Googlebot crawls only ~50-120 URLs a day.
- Part of the drop is also seasonal: answer-key searches peak in the 2-3 weeks after an exam (Group 1 prelims was on 27 Sep).

## Done (2026-11-30 / 12-01)
- www -> apex 301; app host noindex; the sitemaps are submitted and read (9,592 URLs).
- Login/register URL flood: links are now bare and nginx sends noindex on them (b50f140).

## Plan
P1 (user, this week): in Search Console, use URL Inspection -> Request indexing on the answer-key hubs, /group-4-notification-2026, and the home page. Use Validate fix on "Alternate page with proper canonical" and "Blocked by robots.txt".
P2 (decision): make the archive worth indexing.
  - a) Show explanations publicly (keep timed tests, PDFs and tracking behind sign-in). This is the main lever.
  - b) noindex + drop from the sitemap: questions with no explanation, junk-slug or very short stems (e.g. /q/a-r/), and paginated listings past page 1. Index fewer, stronger pages.
  - c) Add a real intro, key facts and an FAQ to each subject/topic hub.
P3: Event calendar. Publish answer-key and notification pages before each exam and result, linked from the home page. Traffic here is exam-driven.
P4: Links and brand. Link site pages from the Telegram and WhatsApp channels and YouTube descriptions. Brand queries ("tnpsc mentor") convert at 80%.
P5: Weekly check: Pages report (Crawled/Discovered trend), Performance (clicks vs the previous 4 weeks).
