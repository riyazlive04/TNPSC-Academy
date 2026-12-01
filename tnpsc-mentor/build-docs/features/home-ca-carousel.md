# Home page: current-affairs carousel, Log in, automatic CA rebuild

Status: approved 2026-12-01; built.

## Purpose
- The logo inside the signed-in web app goes to `/test-arena`, not the site home `/`.
- `/` (question-archive hub) shows no current affairs, and the static site has no "Log in" entry.
- The public CA pages only change when someone runs `rebuild.sh` by hand. Live pages stop at 17 Nov 2026, though days up to 25 Nov are approved.

## Architecture
1. **Carousel on `/`**
   - `scripts/ca-archive/build.mjs` also writes `ca-dist/_home-strip.html`, a fragment of the latest 10 public days.
   - Each card shows: date (EN/TA), notes count, first 3 headlines, and a link to `/current-affairs/<date>/`.
   - The hub (`scripts/qbank/render.mjs`) carries an nginx SSI include under the hero.
   - nginx changes:
     - `location = /` gets `ssi on; ssi_silent_errors on;`.
     - An `internal` location aliases the fragment.
   - Result: every CA rebuild refreshes the home page without rebuilding the 5,573-page question archive, and the cards are server-rendered and crawlable.
   - The track uses CSS scroll-snap, plus prev/next buttons for mouse users.
   - **No images.** The app's thumbnails are newspaper/pipeline images in a private bucket, and putting them on the public web is a copyright risk.
2. **Log in**
   - Static header (qbank + CA pages share `page()`): add "Log in" next to "Free account".
   - Hub hero: add a "Log in" button.
   - Both link to `/app`, which sends signed-in users to `/test-arena` and everyone else to `/login`.
3. **Logo**
   - In `AppLayout`, on web only, the logo is `<a href="/">`. On the apex that is the site home; on app.tnpscmentors.in `/` opens the app.
   - Android keeps `/test-arena`.
4. **Automatic rebuild**
   - `rebuild.sh --if-changed` exports (1 s), compares the export's md5 with the last built one, and builds only on change (about 11 s).
   - `flock` stops two runs overlapping.
   - Root cron runs it every 10 minutes.
   - It catches every source: the agent writing to `ca_magazine`, approving, hiding, and direct edits.
   - Approval is still the publication gate; unapproved days stay off the site.

## Impact map
- `scripts/qbank/render.mjs`: header and hub change. The live question archive needs a rebuild on the VPS. That also ships the "similar questions" change (ccc7e46), which is not live yet.
- `scripts/ca-archive/build.mjs` and `verify.mjs`: new fragment output.
- `scripts/ca-archive/rebuild.sh`: new mode; manual runs are unchanged.
- Live nginx conf: certbot-drifted, so edit it in place with a backup.
- `src/components/Layout/AppLayout.tsx`: logo target, web only.
- VPS root crontab: one line.

## Edge cases
- Fragment missing → `ssi_silent_errors` drops it and the hub still renders.
- No public days → the fragment is empty.
- A failed build or verify leaves the live tree untouched, and the stamp is not updated, so the next tick retries.
- Export fails → `set -e` exits before anything changes.

## Acceptance criteria
- `/` shows the latest public CA days as cards, and each card opens that day.
- "Log in" appears on every static page. Clicking it sends a signed-in user to `/test-arena` and a signed-out user to `/login`.
- On web, the logo in the signed-in app goes to `/`.
- Approving a day makes it appear on `/` and `/current-affairs/` within about 10 minutes, with no manual step.
- An unchanged export does not trigger a build.
