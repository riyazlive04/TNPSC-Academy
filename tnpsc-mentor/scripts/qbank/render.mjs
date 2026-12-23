// ─── HTML for the public question archive ────────────────────────────────────
// Every page is finished HTML: the question, its options and the answer are in
// the markup, not fetched by script. That is the whole point — a crawler that
// cannot run JavaScript still sees the full question, which is what lets an
// exact-match search for a question's wording find this site.
//
// The look is the answer-key pages' look (src/components/Landing/AnswerKeyChrome.tsx
// and src/pages/AnswerKeyPage.tsx): same header, same sidebar boxes, same
// feature cards, same footer, same sticky mobile bar, same violet. Those pages
// are what a stranger from Google already meets, and two different public faces
// on one domain would be a worse experience than either alone.
//
// Tokens are copied from src/index.css as literal hex because this tree is
// built outside Vite and loads no Tailwind. Light only, deliberately: the
// answer-key pages call useForceLightTheme(), so a dark-mode archive would be
// the odd one out.

import katex from 'katex'
import { ALL_UNITS } from './taxonomy.mjs'
import { stemHtml } from './stemfmt.mjs'
import { norm, parseQuery, runSearch } from './search.mjs'

export const ORIGIN = 'https://tnpscmentors.in'
export const BASE = '/questions'
/**
 * Where the archive's hub page answers. The tree's FILES all live under BASE
 * (that is the directory nginx serves and deploy.sh rsyncs), but the hub is
 * the site's home page: nginx answers `/` with questions/index.html and 301s
 * `/questions/` to it, so the hub has exactly one URL and it is the root one.
 * Every link, canonical and breadcrumb that means "the hub" uses this; every
 * asset and inner page keeps BASE.
 */
export const HUB_PATH = '/'
/** The app the pages send people to. */
export const APP_ORIGIN = 'https://app.tnpscmentors.in'
export const BRAND = 'TNPSC Mentors'
// The apex, not APP_ORIGIN: both hostnames serve the same SPA, but only the
// apex also serves this archive, so it is the only host a ?from=/questions/...
// round trip can come back to.
export const APP_REGISTER = `${ORIGIN}/register`
export const APP_LOGIN = `${ORIGIN}/login`
/** "Log in" in the chrome: /app sends a signed-in visitor to the app, anyone else to /login. */
export const APP_ENTRY = `${ORIGIN}/app`
/** Where nginx SSI-includes the current-affairs strip (scripts/ca-archive writes it). */
export const CA_STRIP_SSI = '<!--# include virtual="/current-affairs/_home-strip.html" -->'
/**
 * Pages link to APP_LOGIN / APP_REGISTER bare; AUTH_FROM_SCRIPT adds ?from=<this page>
 * at click time. Baking ?from= into every page's href gave Google ~2,200 unique
 * login/register URLs (Search Console, 2026-12-01) to crawl and index.
 */
export const AUTH_FROM_SCRIPT = `<script>(function(){var L=${JSON.stringify(APP_LOGIN)},R=${JSON.stringify(APP_REGISTER)};
function f(e){var a=e.target.closest&&e.target.closest('a[href]');if(!a||location.pathname==='/')return;
var h=a.getAttribute('href');if(h===L||h===R)a.setAttribute('href',h+'?from='+encodeURIComponent(location.pathname));}
['click','auxclick','contextmenu'].forEach(function(t){document.addEventListener(t,f);});})();<\/script>`

/** The Play listing. Kept byte-for-byte in step with src/lib/playStore.ts. */
export const PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.tnpscmentor.app&pcampaignid=web_share'

/** The same accounts the answer-key pages link to. */
export const YOUTUBE_URL = 'https://www.youtube.com/@TNPSCMentors4you'
export const INSTAGRAM_URL = 'https://www.instagram.com/mentorstnpsc/?hl=en'
export const TELEGRAM_URL = 'https://t.me/+fnGJ6TbCiI8wNTY1'
export const FACEBOOK_URL = 'https://www.facebook.com/profile.php?id=61591260240425&sk=about'

// ─── Text ────────────────────────────────────────────────────────────────────

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c])
}

/** For a <title>/description/JSON-LD string: collapse whitespace, drop markup. */
export function plain(s, maxLen = 0) {
  let out = String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  if (maxLen && out.length > maxLen) out = out.slice(0, maxLen - 1).replace(/\s+\S*$/, '') + '…'
  return out
}

// ─── Bilingual ───────────────────────────────────────────────────────────────
// Every page carries both languages at once. A visitor picks one with the
// control in the header and CSS hides the other; with JavaScript off, or on a
// crawler, both stay visible — which is also how the Tamil question text keeps
// getting indexed. Nothing is ever fetched or swapped: the words are all
// already on the page.

/** English half of a bilingual pair. */
export function en(html) {
  return `<span class="l-en">${html}</span>`
}
/** Tamil half. Carries lang=ta so a screen reader changes voice. */
export function ta(html) {
  return `<span class="l-ta tamil" lang="ta">${html}</span>`
}
/** English half of a bilingual block — a table, a list, several paragraphs. */
export function enBlock(html) {
  return `<div class="l-en">${html}</div>`
}
/** Tamil half of a bilingual block. */
export function taBlock(html) {
  return `<div class="l-ta tamil" lang="ta">${html}</div>`
}

/** Both halves of a label, escaped and stacked. For content. */
export function both(e, t) {
  return `${en(esc(e))}${t ? ta(esc(t)) : ''}`
}

/**
 * A label for chrome — a button, a nav link, a stat caption. Shows English by
 * default and Tamil only once the visitor has chosen it, because stacking two
 * languages inside a pill makes the furniture taller than the thing it points
 * at. Content uses both() and stacks.
 */
export function one(e, t) {
  return `<span class="one">${both(e, t)}</span>`
}

// ─── Math ────────────────────────────────────────────────────────────────────
// Ported from src/components/UI/MathText.tsx, including its literal-dollar
// guard, so an aptitude stem reads the same here as it does in the app. The two
// copies are identical as of 2026-10-03; if that file's rules change, change
// these too.

const MATH_RE = /\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g

function isLiteralDollarSpan(s) {
  if (/[\\^_{}]/.test(s)) return false
  // Indic script with no LaTeX around it is a sentence that happens to sit
  // between two stray dollar signs, not an equation. The test comes after the
  // one above on purpose: this bank really does write fractions with Tamil
  // operands — \dfrac{மதிப்பெண்களின் கூட்டுத்தொகை}{மாணவர்களின் எண்ணிக்கை} is a
  // perfectly good "sum of marks over number of students" — and those carry a
  // backslash or a brace, so they are already settled as mathematics above.
  if (/[\u0900-\u0DFF]/.test(s)) return true
  if (/\b(billion|million|trillion|crore|lakh)\b/i.test(s)) return true
  // A number followed by a word, as in "A sum grows from $400 to $500" — the
  // span captured between the two dollar signs is "400 to ", which carries only
  // one short word and so slipped past the two-long-words test below. Genuine
  // single-$ math ("$x$", "$2+3$", "$n = 5$") has no digit-then-word pair.
  if (/\d[\d,.]*\s+[A-Za-z]/.test(s)) return true
  return (s.match(/[A-Za-z]{3,}/g) ?? []).length >= 2
}

const mathCache = new Map()

function tex(src) {
  const hit = mathCache.get(src)
  if (hit !== undefined) return hit
  let html
  try {
    html = katex.renderToString(src, {
      throwOnError: false,
      displayMode: false,
      output: 'html',
      // 'ignore', not the default 'warn': this bank legitimately typesets Tamil
      // words as operands inside \dfrac{}, and KaTeX logs a line per character
      // for it. Hundreds of those hide the warnings worth reading.
      strict: 'ignore',
    })
  } catch {
    html = esc(src)
  }
  mathCache.set(src, html)
  return html
}

/** Escaped HTML with any LaTeX typeset. Safe to wrap every stem and option. */
export function mathText(s) {
  const text = String(s ?? '')
  if (text === '') return ''
  if (!/[\\$]/.test(text)) return esc(text)

  let out = ''
  let last = 0
  MATH_RE.lastIndex = 0
  let m
  while ((m = MATH_RE.exec(text)) !== null) {
    out += esc(text.slice(last, m.index))
    if (m[4] != null && isLiteralDollarSpan(m[4])) out += esc(m[0])
    else out += tex((m[1] ?? m[2] ?? m[3] ?? m[4] ?? '').trim())
    last = m.index + m[0].length
  }
  out += esc(text.slice(last))
  return out
}

export function hasMath(...parts) {
  return parts.some((p) => {
    const s = String(p ?? '')
    if (!/[\\$]/.test(s)) return false
    MATH_RE.lastIndex = 0
    let m
    while ((m = MATH_RE.exec(s)) !== null) {
      if (!(m[4] != null && isLiteralDollarSpan(m[4]))) return true
    }
    return false
  })
}

/** Paragraph-split prose with its maths typeset. */
export function prose(s) {
  const text = String(s ?? '').trim()
  if (!text) return ''
  return text
    .split(/\n{2,}/)
    .map((p) => `<p>${mathText(p.trim()).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

/**
 * The opening of an explanation — the part that is given away.
 *
 * Every question page used to carry the stem, four options and a letter, and
 * nothing else that was its own: the explanation, the one piece of writing that
 * differs from question to question, was held back entirely. Google read 5,273
 * pages built from the same handful of sentences and filed most of them under
 * "Crawled – currently not indexed", which is what it says when a page is real
 * but not worth a slot. A page has to say something before it can rank for it.
 *
 * So the first paragraph goes out. Not blurred, not hidden behind CSS, not
 * served to crawlers and withheld from people — the same words for everyone,
 * which is the only version of this that is not cloaking. What stays behind the
 * sign-in is the rest of the reasoning, the option-by-option breakdown, the
 * Tamil, and the video: still the larger half, and still the reason to sign up.
 *
 * Cut on a sentence boundary, never mid-word, and never so close to the end of
 * the text that the gate would be promising three more words.
 *
 * The cut is a SHARE of the text, not a fixed character count. The bank's
 * median explanation is 362 characters, so a flat 320 would hand over nearly
 * all of almost every one of them; `share` keeps a real remainder behind the
 * gate on a short explanation and still lets a long one lead with a full
 * paragraph. `whole` is the length below which splitting is just mean — those
 * go out complete and lean on the option breakdown and the Tamil to earn the
 * sign-up.
 */
export function excerpt(s, { max = 320, min = 80, share = 0.6, whole = 180 } = {}) {
  const text = plain(s)
  if (!text) return { text: '', truncated: false }
  if (text.length <= whole) return { text, truncated: false }

  const limit = Math.min(max, Math.max(min, Math.round(text.length * share)))
  if (text.length <= limit) return { text, truncated: false }

  const window = text.slice(0, limit + 1)
  // Prefer the last sentence end inside the window; fall back to a word break.
  const stop = Math.max(
    window.lastIndexOf('. '),
    window.lastIndexOf('? '),
    window.lastIndexOf('! '),
  )
  let cut = stop >= min ? stop + 1 : window.slice(0, limit).replace(/\s+\S*$/, '').length
  if (cut < min) cut = Math.min(text.length, limit)
  return { text: text.slice(0, cut).trim(), truncated: cut < text.length }
}

/**
 * Is this string mostly Tamil script?
 *
 * 802 of the 5,274 rows have Tamil prose sitting in the ENGLISH explanation
 * column — a loading fault in the bank, not something this renderer can repair.
 * It matters here because the excerpt is the one piece of explanation text that
 * gets indexed: dropped into the English slot it would be hidden from a reader
 * in Tamil mode, shown to a reader in English mode who cannot read it, and
 * handed to Google tagged `en`. Route it by what the characters actually are.
 */
export function isTamil(s) {
  const text = String(s ?? '')
  if (!text) return false
  return (text.match(/[஀-௿]/g) || []).length / text.length > 0.3
}

// ─── Stylesheet ──────────────────────────────────────────────────────────────
// Hand-written to match the Tailwind classes AnswerKeyChrome.tsx uses. Values
// come from src/index.css (:root) and tailwind.config.js (radii, shadows).

export const CSS = `:root{
  color-scheme:light;
  --brand:#6E4FE8; --brand-dark:#6446E0; --brand-deep:#5B3DD6; --brand-soft:#E6E1FB;
  --secondary:#8A5CF0;
  --canvas:#F4F1F9; --card:#FFFFFF; --ink:#221E3A; --ink2:#6E6986; --line:#E7E3F0;
  --gray-50:#FAFAFB;
  --correct:#00B28C; --correct-soft:#DDF2EA; --correct-ink:#047857;
  --accent:#FF6B4A; --gold-soft:#FDF0D9; --gold-ink:#9A6300;
  --shadow-soft:0 12px 28px rgb(88 72 200 / .08);
  --shadow-pill:0 2px 8px rgb(88 72 200 / .06);
  --r-field:16px; --r-tile:18px; --r-card:20px; --r-hero:24px;
  --head-h:62px;
}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
body{margin:0;background:var(--canvas);color:var(--ink);
  font-family:'Inter','Noto Sans Tamil',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
  font-size:16px;line-height:1.65;-webkit-font-smoothing:antialiased}
h1,h2,h3,h4,.font-heading{font-family:'Plus Jakarta Sans','Anek Tamil',system-ui,sans-serif;
  letter-spacing:-.018em;font-weight:700}
.tamil{font-family:'Noto Sans Tamil','Inter',sans-serif}
a{color:var(--brand);text-decoration:none}
a:hover{text-decoration:underline}
img{max-width:100%}
:focus-visible{outline:2px solid var(--brand);outline-offset:2px;border-radius:8px}
.shell{max-width:1152px;margin:0 auto;padding:0 16px}
@media (min-width:640px){.shell{padding:0 24px}}

/* ── Language switch. Without JS both languages show, which is what a crawler
      sees too; picking one hides the other. ─────────────────────────────────*/
html[data-lang="en"] .l-ta{display:none!important}
html[data-lang="ta"] .l-en{display:none!important}
/* Content stacks: the English line, then the Tamil under it. Two languages
   running together on one line is unreadable in either. */
.l-en,.l-ta{display:block}
.l-ta{font-size:.94em}
/* Chrome does not stack. A nav link, a button or a stat label doubled in height
   makes the furniture shout louder than the question, so these show English
   until somebody actually asks for Tamil — and then they show only Tamil. The
   words in here are navigation, not content, so nothing is lost to a crawler. */
.one .l-en,.one .l-ta{display:inline}
html:not([data-lang]) .one .l-ta{display:none}
.langset{display:inline-flex;background:var(--canvas);border:1px solid var(--line);
  border-radius:999px;padding:3px;gap:2px}
.langset button{appearance:none;border:0;background:none;cursor:pointer;
  font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-size:12.5px;font-weight:700;
  color:var(--ink2);padding:6px 10px;border-radius:999px;line-height:1;white-space:nowrap}
.langset button:hover{color:var(--brand-dark)}
html:not([data-lang]) .langset button[data-lang-set=""],
html[data-lang="en"] .langset button[data-lang-set="en"],
html[data-lang="ta"] .langset button[data-lang-set="ta"]{background:var(--card);
  color:var(--brand-dark);box-shadow:var(--shadow-pill)}

/* ── First-visit language prompt ─────────────────────────────────────────────
   A port of src/components/Landing/LandingLangPrompt.tsx, which the answer-key
   pages already show a first-time visitor. Same card, same two colours, same
   wording — somebody who meets both pages should meet the same question once,
   not two different ones.

   The two button colours are fixed hex rather than theme tokens, as in the
   original: white labels have to stay legible on both, and the palette's blue
   and coral do not hold that at every weight. */
html.lang-asking{overflow:hidden}
.langask{position:fixed;inset:0;z-index:55;display:grid;place-items:center;padding:16px;
  background:rgb(34 30 58 / .5);backdrop-filter:blur(4px);overflow-y:auto;
  animation:askin .18s ease-out}
.langask[hidden]{display:none}
@keyframes askin{from{opacity:0}to{opacity:1}}
.langask .card{width:100%;max-width:384px;background:var(--card);border:1px solid var(--line);
  border-radius:24px;padding:20px;box-shadow:0 24px 60px rgb(34 30 58 / .3);
  animation:asksheet .22s cubic-bezier(0,0,.2,1)}
@media (min-width:640px){.langask .card{padding:24px}}
@keyframes asksheet{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:none}}
.langask .brandrow{display:flex;align-items:center;gap:12px}
.langask .brandrow img{height:48px;width:48px;object-fit:contain;flex:0 0 auto}
.langask .brandrow p{margin:0;font-family:'Plus Jakarta Sans',sans-serif;font-size:18px;
  font-weight:800;color:var(--ink)}
.langask .brandrow p b{color:var(--brand)}
.langask h2{margin:20px 0 0}
.langask h2 .ta{display:block;font-size:16px;font-weight:700;color:var(--ink)}
.langask h2 .en{display:block;font-size:14px;font-weight:600;color:var(--ink2);margin-top:2px}
.langask .opts{display:flex;flex-direction:column;gap:12px;margin:16px 0 0}
.langask .opts button{display:flex;align-items:center;justify-content:space-between;gap:12px;
  width:100%;border:0;cursor:pointer;border-radius:14px;padding:16px 20px;text-align:left;
  font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-size:20px;font-weight:700;
  color:#fff;transition:filter .15s ease}
.langask .opts button:hover{filter:brightness(1.1)}
.langask .opts button:active{transform:scale(.98)}
.langask .opts .ta-btn{background:#E4572E}
.langask .opts .en-btn{background:#2A5DB0}
.langask .opts svg{flex:0 0 auto}
/* An escape. The app's version has no way out but a choice, which is right for
   a pay page; this one is reached from a search result, and a reader who wants
   the question in both languages should not have to pick one to see it. */
.langask .both{display:block;width:100%;margin:14px 0 0;background:none;border:0;cursor:pointer;
  font-family:inherit;font-size:13.5px;color:var(--ink2);text-align:center;padding:6px}
.langask .both:hover{color:var(--brand-dark);text-decoration:underline}

/* ── Buttons ─────────────────────────────────────────────────────────────── */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;
  border-radius:999px;padding:11px 20px;font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;
  font-size:14px;font-weight:700;line-height:1.25;text-decoration:none!important;
  transition:all .2s ease;border:1px solid transparent;cursor:pointer;text-align:center}
.btn-brand{background:linear-gradient(135deg,var(--secondary) 0%,var(--brand-deep) 100%);color:#fff}
.btn-brand:hover{filter:brightness(1.1);transform:translateY(-1px)}
.btn-ghost{background:var(--card);border-color:var(--line);color:var(--ink)}
.btn-ghost:hover{border-color:rgb(110 79 232 / .4);color:var(--brand-dark);background:#FBFAFE}
.btn-lg{padding:14px 26px;font-size:15px}

/* ── Install-the-app bar ────────────────────────────────────── */
/* Above the sticky header in the flow, so it scrolls away and the header still
   pins to the top of the viewport. Hidden until the script says this visitor is
   an Android/desktop one who has not dismissed it. */
.installbar{background:var(--brand-soft);border-bottom:1px solid rgb(110 79 232 / .2)}
.installbar .row{display:flex;align-items:center;gap:10px;padding:8px 0}
.installbar img{height:28px;width:28px;object-fit:contain;flex-shrink:0}
.installbar .txt{min-width:0;flex:1}
.installbar .txt b{display:block;font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;
  font-size:13px;font-weight:800;color:var(--brand-dark);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.installbar .txt span{display:none;font-size:12px;color:var(--ink2)}
@media (min-width:560px){.installbar .txt span{display:block}}
.installbar .btn{flex-shrink:0;padding:7px 14px;font-size:13px}
.installbar .x{flex-shrink:0;display:grid;place-items:center;height:28px;width:28px;
  border:0;border-radius:9px;background:none;color:var(--brand-dark);opacity:.55;
  font-size:19px;line-height:1;cursor:pointer}
.installbar .x:hover{opacity:1;background:rgb(110 79 232 / .14)}

/* ── Header ──────────────────────────────────────────────────────────────── */
.site-head{position:sticky;top:0;z-index:30;background:rgb(255 255 255 / .95);
  backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.site-head .row{display:flex;align-items:center;justify-content:space-between;gap:10px;
  min-height:var(--head-h)}
.brand{display:flex;align-items:center;gap:10px;flex-shrink:0}
.brand:hover{text-decoration:none}
.brand img{height:36px;width:36px;object-fit:contain}
.brand .nm{font-family:'Plus Jakarta Sans',sans-serif;font-size:16px;font-weight:800;
  color:var(--ink);white-space:nowrap}
.brand .nm b{color:var(--brand);font-weight:800}
@media (max-width:420px){.brand .nm{display:none}}
.mainnav{display:none;align-items:center;gap:2px}
@media (min-width:980px){.mainnav{display:flex}}
.mainnav>a,.mainnav summary{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;
  border-radius:10px;font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;
  font-size:14.5px;font-weight:700;color:var(--ink);cursor:pointer;white-space:nowrap}
.mainnav>a:hover,.mainnav summary:hover,.dd[open]>summary{background:var(--brand-soft);
  color:var(--brand-dark);text-decoration:none}
/* Menus are <details>: they open by click, Enter and Space, and work with JS off. */
.dd{position:relative}
.dd>summary,.mnav>summary{list-style:none}
.dd>summary::-webkit-details-marker,.mnav>summary::-webkit-details-marker{display:none}
.dd>summary::after{content:'';width:6px;height:6px;border-right:2px solid currentColor;
  border-bottom:2px solid currentColor;transform:translateY(-2px) rotate(45deg)}
.dd-panel{position:absolute;top:calc(100% + 6px);left:0;z-index:40;min-width:250px;
  display:grid;gap:2px;padding:6px;background:var(--card);border:1px solid var(--line);
  border-radius:14px;box-shadow:0 18px 40px rgb(34 30 58 / .14)}
.dd-panel.wide{grid-template-columns:1fr 1fr;min-width:480px}
.dd-panel a,.mnav-panel a{display:block;padding:9px 12px;border-radius:9px;color:var(--ink);
  font-size:14px;font-weight:600;line-height:1.35}
.dd-panel a:hover,.mnav-panel a:hover{background:var(--brand-soft);color:var(--brand-dark);text-decoration:none}
/* Phone / tablet: one Menu button, the same lists as an accordion-like sheet. */
.mnav{display:block}
@media (min-width:980px){.mnav{display:none}}
.mnav>summary{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;
  border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer}
.mnav[open]>summary{background:var(--brand-soft);color:var(--brand-dark)}
.mnav>summary svg{width:20px;height:20px}
/* Absolute to the sticky header (its backdrop-filter would trap position:fixed anyway). */
.mnav-panel{position:absolute;left:0;right:0;top:100%;z-index:40;
  max-height:calc(100vh - var(--mnav-top,var(--head-h)));max-height:calc(100dvh - var(--mnav-top,var(--head-h)));
  overflow-y:auto;box-shadow:0 18px 30px rgb(34 30 58 / .12);background:var(--card);border-top:1px solid var(--line);padding:12px 16px 32px}
.mnav-panel .mh{margin:14px 0 4px;padding:0 12px;font-size:12px;font-weight:800;
  letter-spacing:.06em;text-transform:uppercase;color:var(--ink2)}
.mnav-panel .mh:first-child{margin-top:0}
.mnav-panel .ml{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:2px}
.head-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}
.head-actions .btn{padding:9px 15px;font-size:13.5px}
@media (max-width:639px){.head-actions .btn:not(.login):not(.srch){display:none}}
.head-actions .login{padding:9px 13px}
.head-actions .srch{padding:8px 10px;display:inline-flex}
.head-actions .srch svg{width:18px;height:18px}
/* The search icon has to fit beside the language switch and Log in on a 320px phone, in Tamil. */
@media (max-width:420px){
  .site-head .row{gap:6px}
  .head-actions{gap:4px}
  .brand img{height:30px;width:30px}
  .langset button{padding:6px 7px}
  .head-actions .srch{display:none} /* the Menu button takes its place and lists Search */
  .head-actions .login{padding:9px 9px}
}
/* Tamil labels are ~2x wider: at 320px the logo is the only thing that can give way. */
@media (max-width:340px){html[data-lang="ta"] .brand{display:none}}

/* ── Keyword search ─────────────────────────────────────────────────────── */
.qs-form{display:flex;gap:8px;margin:14px 0 6px}
.qs-form input{flex:1 1 auto;min-width:0;padding:12px 14px;font:inherit;font-size:16px;
  border:1.5px solid var(--line);border-radius:var(--r-field);background:var(--card);color:var(--ink)}
.qs-form input:focus{outline:none;border-color:var(--brand);box-shadow:0 0 0 3px rgb(110 79 232 / .18)}
.qs-form .btn{flex:0 0 auto}
.qs-hint{font-size:13.5px;color:var(--ink2);margin:0 0 8px}
.qs-status{font-weight:600;margin:14px 0 8px}
.qs-years{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 14px;padding:0;list-style:none}
.qs-years a{display:inline-block;padding:4px 11px;border-radius:999px;background:var(--brand-soft);
  color:var(--brand-dark);font-size:13px;font-weight:700;font-variant-numeric:tabular-nums}
.qs-y{font-size:18px;margin:22px 0 8px;scroll-margin-top:calc(var(--head-h) + 10px)}
.qs-list{list-style:none;margin:0;padding:0}
.qs-list li{padding:14px 16px;margin:0 0 8px;background:var(--card);border:1px solid var(--line);
  border-radius:var(--r-field)}
.qs-list .st{display:block;font-weight:700;color:var(--ink);line-height:1.45;overflow-wrap:anywhere}
.qs-list .st .l-ta{font-weight:600;font-size:.95em;margin-top:4px;color:var(--ink2)}
.qs-list .meta{display:block;font-size:13px;color:var(--ink2);margin-top:6px}
.qs-list .ans{display:block;font-size:14px;margin-top:4px;overflow-wrap:anywhere}
.qs-list mark{background:rgb(255 214 10 / .45);color:inherit;border-radius:3px}

/* ── Breadcrumbs ─────────────────────────────────────────────────────────── */
/* Pills, not a slash-separated line: they survive a long question title on a
   phone, and they read as taps rather than as decoration. */
.crumbs{padding:16px 0 0;display:flex;flex-wrap:wrap;gap:7px;align-items:center}
.crumbs a,.crumbs .here{display:inline-block;max-width:100%;border:1px solid var(--line);
  background:var(--card);border-radius:999px;padding:5px 13px;font-size:12.5px;
  color:var(--ink2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.crumbs a:hover{border-color:rgb(110 79 232 / .4);color:var(--brand-dark);text-decoration:none}
.crumbs .here{background:var(--brand-soft);border-color:transparent;color:var(--brand-dark);
  font-weight:600;max-width:min(100%,32ch)}

/* ── Layout: sidebar on the LEFT of the content (user, 2026-12-23) ─────────
   The aside stays after the main column in the DOM, so a phone (stacked) and
   a screen reader still get the content first; only the desktop grid moves it. */
.layout{padding:8px 0 40px}
@media (min-width:1024px){
  .layout{display:grid;grid-template-columns:300px minmax(0,1fr);gap:40px;align-items:start}
  .layout .col-side{order:-1}
}
.col-main{min-width:0}
.col-side{margin-top:32px;min-width:0}
@media (min-width:1024px){.col-side{margin-top:0}}

/* ── Hero ────────────────────────────────────────────────────────────────── */
/* Visually gone, still read by search engines and screen readers. Only for
   content something else on screen is already showing. */
.vh{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;
  clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0}

.hero{padding:22px 0 6px}
.hero h1{font-size:clamp(23px,4.2vw,34px);line-height:1.28;margin:12px 0 10px}
.hero .lede{color:var(--ink2);font-size:16.5px;margin:0 0 18px;max-width:62ch}
.eyebrow{display:inline-flex;align-items:center;gap:7px;background:var(--brand-soft);
  color:var(--brand-dark);font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;
  font-size:12.5px;font-weight:700;padding:6px 13px;border-radius:999px}
.stats{display:flex;gap:10px;flex-wrap:wrap;margin:0;padding:0;list-style:none}
.stats li{background:var(--card);border:1px solid var(--line);border-radius:var(--r-field);
  padding:10px 16px;font-size:13px;color:var(--ink2);box-shadow:var(--shadow-pill)}
.stats b{display:block;font-family:'Plus Jakarta Sans',sans-serif;font-size:20px;
  font-weight:800;color:var(--brand);letter-spacing:-.01em}

.hero-cta{display:flex;flex-wrap:wrap;gap:10px;margin:20px 0 0}

/* ── Current-affairs strip on the home page (scripts/ca-archive _home-strip.html) ── */
.ca-strip{margin:8px 0 0}
.ca-strip-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.ca-strip-nav{display:none;gap:6px}
@media (hover:hover){.ca-strip-nav{display:flex}}
.ca-strip-nav button{width:36px;height:36px;border-radius:999px;border:1px solid var(--line);
  background:var(--card);color:var(--ink);font-size:20px;line-height:1;cursor:pointer}
.ca-strip-nav button:hover{border-color:var(--brand);color:var(--brand)}
.ca-track{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;list-style:none;
  margin:0;padding:4px 2px 12px;scrollbar-width:thin;overscroll-behavior-x:contain}
.ca-track>li{flex:0 0 min(78vw,260px);scroll-snap-align:start;display:flex}
.ca-card{flex:1;display:flex;flex-direction:column;gap:6px;background:var(--card);
  border:1px solid var(--line);border-radius:var(--r-tile);padding:14px 16px;color:var(--ink);
  box-shadow:var(--shadow-pill)}
.ca-card:hover{border-color:rgb(110 79 232 / .4);text-decoration:none}
.ca-date{font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-weight:800;font-size:16px;color:var(--brand-dark)}
.ca-count{font-size:12.5px;color:var(--ink2)}
.ca-heads{margin:4px 0 0;padding-left:18px;font-size:13.5px;line-height:1.45;flex:1}
.ca-heads li{margin:0 0 5px}
.ca-go{font-weight:700;font-size:13.5px;color:var(--brand)}
.ca-all{align-items:center;justify-content:center;text-align:center;font-weight:700;color:var(--brand);
  background:var(--brand-soft)}

/* ── Scroll reveal, the counterpart of Landing/Reveal.tsx ─────────────────────
   Progressive enhancement: where view() timelines are unsupported the sections
   simply sit there, already visible, which is the correct fallback for content
   whose whole job is to be readable. */
@supports (animation-timeline: view()) {
  @media (prefers-reduced-motion: no-preference){
    .reveal{animation:revealin linear both;animation-timeline:view();
      animation-range:entry 10% cover 26%}
  }
}
@keyframes revealin{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}

/* Somebody who asked for less motion gets the card's final state and nothing
   moving. The React original deliberately ignores this because it is the point
   of that page; here the card is an illustration beside the questions. */
@media (prefers-reduced-motion: reduce){
  .reveal{animation:none!important}
}

.hero-cta{display:flex;flex-wrap:wrap;gap:10px;margin:20px 0 0}

/* ── Scroll reveal, the counterpart of Landing/Reveal.tsx ─────────────────────
   Progressive enhancement: where view() timelines are unsupported the sections
   simply sit there, already visible, which is the correct fallback for content
   whose whole job is to be readable. */
@supports (animation-timeline: view()) {
  @media (prefers-reduced-motion: no-preference){
    .reveal{animation:revealin linear both;animation-timeline:view();
      animation-range:entry 10% cover 26%}
  }
}
@keyframes revealin{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}

/* Somebody who asked for less motion gets the card's final state and nothing
   moving. The React original deliberately ignores this because it is the point
   of that page; here the card is an illustration beside the questions. */
@media (prefers-reduced-motion: reduce){
  .reveal{animation:none!important}
}

/* ── Cards & grids ───────────────────────────────────────────────────────── */
h2.sec{font-size:21px;margin:34px 0 4px}
p.sub{color:var(--ink2);font-size:14.5px;margin:4px 0 0;max-width:62ch}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));
  margin:18px 0 6px;padding:0;list-style:none}
.tile{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);
  padding:18px;box-shadow:var(--shadow-soft);display:flex;flex-direction:column;gap:7px;
  transition:all .2s ease}
.tile:hover{border-color:rgb(110 79 232 / .4);transform:translateY(-2px)}
.tile a.t{font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-size:16.5px;
  font-weight:700;color:var(--ink);line-height:1.35}
.tile a.t:hover{color:var(--brand-dark);text-decoration:none}
.tile .meta{font-size:13px;color:var(--ink2);margin-top:auto;padding-top:10px;
  display:flex;flex-wrap:wrap;gap:7px;align-items:center}
.tile .meta b{color:var(--brand);font-weight:700}
.chip{display:inline-block;background:var(--gold-soft);color:var(--gold-ink);font-size:11.5px;
  font-weight:700;padding:3px 10px;border-radius:999px;font-family:'Plus Jakarta Sans',sans-serif}

/* ── Listing rows ────────────────────────────────────────────────────────── */
.rows{list-style:none;padding:0;margin:16px 0;background:var(--card);
  border:1px solid var(--line);border-radius:var(--r-card);overflow:hidden;
  box-shadow:var(--shadow-soft)}
.rows li{border-bottom:1px solid var(--line)}
.rows li:last-child{border-bottom:0}
.rows a.r{display:flex;gap:13px;align-items:baseline;padding:14px 16px;color:var(--ink)}
.rows a.r:hover{background:var(--gray-50);color:var(--brand-dark);text-decoration:none}
.rows .n{color:var(--ink2);font-size:13px;flex:0 0 auto;font-variant-numeric:tabular-nums;
  min-width:26px}
.rows .q{flex:1 1 auto;font-size:15.5px;line-height:1.5}
.rows .go{flex:0 0 auto;color:var(--ink2);font-size:15px;align-self:center}

/* ── Sidebar box — the answer-key pages' pattern ─────────────────────────── */
.sidebox{overflow:hidden;border-radius:var(--r-card);border:1px solid var(--line);
  margin-bottom:18px;background:var(--card)}
.sidebox>p{margin:0;border-bottom:1px solid var(--line);padding:11px 16px;
  font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-size:12px;font-weight:700;
  text-transform:uppercase;letter-spacing:.06em;color:var(--brand-dark)}
.sidebox ul{list-style:none;margin:0;padding:0}
.sidebox li{border-top:1px solid var(--line)}
.sidebox li:first-child{border-top:0}
.sidebox a{display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:12px 16px;font-size:14px;font-weight:500;color:var(--ink)}
.sidebox a:hover{background:var(--gray-50);color:var(--brand-dark);text-decoration:none}
.sidebox a[aria-current]{background:var(--gray-50);color:var(--brand-dark);font-weight:700}
.sidebox a .lbl{min-width:0}
.sidebox a .go{color:var(--ink2);flex:0 0 auto;font-variant-numeric:tabular-nums;font-size:13px}

/* ── A question ──────────────────────────────────────────────────────────── */
article.q{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);
  padding:20px;box-shadow:var(--shadow-soft);margin:16px 0}
@media (min-width:640px){article.q{padding:26px}}
article.q h1,article.q .stem{font-size:clamp(19px,3vw,23px);line-height:1.45;margin:0;
  font-weight:700;font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif}
article.q h1 .l-ta,article.q .stem .l-ta{font-size:.93em;margin-top:10px;padding-top:10px;
  border-top:1px dashed var(--line);font-weight:600}
/* ── Structured stems: match tables, statement lists, assertion/reason ───── */
.stem-body{margin:16px 0 0}
.stem-body>.l-ta{margin-top:14px;padding-top:12px;border-top:1px dashed var(--line)}
table.match{width:100%;border-collapse:collapse;font-size:15px;margin:0}
table.match thead th{font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-size:12px;
  font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--brand-dark);
  background:var(--brand-soft);padding:9px 12px;text-align:left}
table.match thead th:first-child{border-radius:10px 0 0 10px}
table.match thead th:last-child{border-radius:0 10px 10px 0}
table.match td,table.match tbody th{padding:10px 8px;border-bottom:1px solid var(--line);
  vertical-align:top;text-align:left;line-height:1.5}
table.match tbody th{width:1%;white-space:nowrap;color:var(--brand);font-weight:700;
  font-family:'Plus Jakarta Sans',sans-serif;font-size:14px;padding-right:4px}
table.match tbody tr:last-child td,table.match tbody tr:last-child th{border-bottom:0}
/* Two columns side by side need room. Below that they stack, which is still
   paired because each row keeps its letter and its number together. */
@media (max-width:560px){
  table.match,table.match tbody,table.match tr,table.match td,table.match th{display:block;width:auto}
  table.match thead{display:none}
  table.match tbody tr{border-bottom:1px solid var(--line);padding:8px 0}
  table.match tbody tr:last-child{border-bottom:0}
  table.match td,table.match tbody th{border-bottom:0;padding:3px 0;display:inline-block;
    vertical-align:top}
  table.match tbody th{padding-right:8px}
  table.match td{width:calc(100% - 42px)}
}
ul.stem-list{list-style:none;margin:0;padding:0}
ul.stem-list li{display:flex;gap:10px;align-items:flex-start;padding:7px 0;font-size:15.5px;
  line-height:1.55}
ul.stem-list li b{flex:0 0 auto;color:var(--brand);font-family:'Plus Jakarta Sans',sans-serif;
  font-weight:700;min-width:30px}
.stem-ar{display:grid;gap:10px}
.stem-ar p{margin:0;padding:12px 14px;background:var(--canvas);border-left:3px solid var(--brand);
  border-radius:0 10px 10px 0;font-size:15.5px;line-height:1.55}
.stem-lines{font-size:15.5px;line-height:1.7}
.stem-tail{margin:12px 0 0;font-size:14.5px;color:var(--ink2)}

.figs{display:flex;flex-wrap:wrap;gap:12px;margin:16px 0}
.figs img{max-height:280px;width:auto;border:1px solid var(--line);border-radius:12px;
  background:#fff;padding:5px;object-fit:contain}
ol.opts{list-style:none;padding:0;margin:18px 0 0}
ol.opts li{display:flex;gap:12px;align-items:flex-start;border:1.5px solid var(--line);
  border-radius:var(--r-field);padding:13px 15px;margin:0 0 9px;background:var(--card)}
ol.opts li .k{flex:0 0 28px;height:28px;border-radius:9px;background:var(--brand-soft);
  color:var(--brand-dark);font-weight:800;font-size:13px;display:grid;place-items:center;
  font-family:'Plus Jakarta Sans',sans-serif}
ol.opts li .v{flex:1 1 auto;font-size:15.5px;line-height:1.5;min-width:0}
ol.opts li .v .l-ta{color:var(--ink2);font-size:14.5px;margin-top:3px}
ol.opts li.ok{border-color:var(--correct);background:var(--correct-soft)}
ol.opts li.ok .k{background:var(--correct);color:#fff}
ol.opts li .opt-img{display:block;max-height:120px;margin-top:8px;border-radius:10px;background:#fff}
.tick{margin-left:auto;flex:0 0 auto;color:var(--correct-ink);font-weight:700;font-size:12.5px;
  font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;align-self:center;white-space:nowrap}
.verdict{display:flex;align-items:center;gap:13px;margin:18px 0 0;padding:15px 17px;
  background:var(--correct-soft);border-radius:var(--r-field);border:1px solid rgb(0 178 140 / .25)}
.verdict .big{background:var(--correct);color:#fff;width:36px;height:36px;border-radius:11px;
  display:grid;place-items:center;font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;
  font-size:17px;flex:0 0 auto}
.verdict .lab{display:block;font-size:11.5px;font-weight:700;color:var(--correct-ink);
  text-transform:uppercase;letter-spacing:.05em;
  font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif}
.verdict .val{display:block;font-size:15.5px;font-weight:600;color:var(--ink);line-height:1.4;
  margin-top:2px}

/* ── The locked explanation ──────────────────────────────────────────────── */
section.exp{margin:20px 0 0;padding:18px 0 0;border-top:1px solid var(--line)}
section.exp>h2{font-size:13px;text-transform:uppercase;letter-spacing:.07em;color:var(--ink2);
  margin:0 0 10px;font-weight:700}
section.exp p{margin:0 0 10px;font-size:15.5px;line-height:1.68}
/* The given-away opening of the explanation. Full contrast, selectable, no
   filter: it is ordinary body copy and must not read as a teaser. The blurred
   bars below continue straight on from it, so no margin between the two. */
.exp-lede{margin:0 0 2px}
.exp-lede p{margin:0 0 10px;font-size:15.5px;line-height:1.68;color:var(--ink)}
.exp-lede p:last-child{margin-bottom:0}
.blurred{padding:2px 0 12px;filter:blur(5px);opacity:.45;user-select:none;pointer-events:none}
.blurred span{display:block;height:11px;border-radius:999px;background:var(--ink2);margin:10px 0}
.blurred span:nth-child(1){width:97%}
.blurred span:nth-child(2){width:88%}
.blurred span:nth-child(3){width:93%}
.blurred span:nth-child(4){width:61%}
.unlock{background:var(--brand-soft);border-radius:var(--r-card);padding:20px;margin-top:-8px}
/* The -8px above tucks the card under the fading blur. With nothing left to
   blur the card follows the opening paragraph directly, and needs real space. */
.exp-lede + .unlock{margin-top:16px}
.unlock .ask{margin:0 0 13px;font-size:16.5px;font-weight:700;color:var(--ink);
  font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;line-height:1.4}
.unlock ul{margin:0 0 17px;padding:0;list-style:none;font-size:14.5px;color:#4A3F7A}
.unlock ul li{padding:4px 0 4px 24px;position:relative;line-height:1.5}
.unlock ul li::before{content:"✓";position:absolute;left:0;top:4px;color:var(--brand);
  font-weight:800;font-size:13px}
.unlock .alt{margin:13px 0 0;font-size:13.5px;color:#5A4F8A;line-height:1.55}
.unlock .btn{width:100%}
@media (min-width:480px){.unlock .btn{width:auto}}
.why{list-style:none;padding:0;margin:10px 0 0}
.why li{font-size:14.5px;color:var(--ink2);padding:7px 0 7px 12px;border-left:2px solid var(--line)}
.exp-ta{margin-top:14px;padding-top:12px;border-top:1px dashed var(--line)}

/* ── Question-page blocks: insights, explanation, repeat, contents ───────── */
.exp-open{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);
  padding:20px;margin:16px 0;box-shadow:var(--shadow-soft);scroll-margin-top:calc(var(--head-h) + 12px)}
.exp-open h2{margin:0 0 10px}
.exp-open h3{margin:18px 0 8px;font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;
  font-size:15px;font-weight:800;color:var(--ink)}
.exp-open p{margin:0 0 10px;font-size:15.5px;line-height:1.65;color:var(--ink)}
.exp-open .l-ta{margin-top:12px;padding-top:12px;border-top:1px dashed var(--line)}
.exp-open ul.why{margin:0;padding-left:20px}
.exp-open ul.why li{margin:0 0 7px;font-size:15px;line-height:1.6;color:var(--ink2)}
.exp-open ul.why b{color:var(--ink)}
.exp-open .exp-video{display:inline-block;margin-top:12px;font-weight:700;color:var(--brand-dark)}
.repeat{border:1px solid var(--brand);background:var(--brand-soft);border-radius:var(--r-card);
  padding:16px 18px;margin:16px 0}
.repeat .r-lab{margin:0 0 6px;font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-size:12px;
  font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--brand-dark)}
.repeat p{margin:0;font-size:14.5px;color:var(--ink);line-height:1.55}
.repeat .r-links{margin-top:10px;display:flex;flex-wrap:wrap;gap:8px}
.repeat .r-links a{background:var(--card);border:1px solid var(--line);border-radius:999px;
  padding:5px 12px;font-size:13.5px;font-weight:700;color:var(--brand-dark)}
.repeat .r-links a:hover{border-color:var(--brand);text-decoration:none}
.toc{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);
  padding:16px 18px;margin:18px 0}
.toc .lab{margin:0 0 10px;font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-size:11.5px;
  font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:var(--ink2)}
.toc ol{margin:0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:8px 10px;
  counter-reset:toc}
.toc li{counter-increment:toc}
.toc a{display:inline-block;background:var(--canvas);border:1px solid var(--line);
  border-radius:999px;padding:7px 14px;font-size:13.5px;font-weight:600;color:var(--ink)}
.toc a::before{content:counter(toc) ". ";color:var(--brand);font-weight:700}
.toc a:hover{border-color:var(--brand);color:var(--brand-dark);text-decoration:none}

/* ── A named section of a question page ──────────────────────────────────── */
.sec-block{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);
  padding:20px;margin:16px 0;box-shadow:var(--shadow-soft);scroll-margin-top:calc(var(--head-h) + 12px)}
@media (min-width:640px){.sec-block{padding:24px 26px}}
.sec-block>h2{font-size:19px;margin:0 0 12px;line-height:1.35}
.answer-line{margin:0;font-size:17px;line-height:1.55}
.answer-line b{color:var(--correct-ink);background:var(--correct-soft);padding:2px 8px;
  border-radius:8px;font-weight:700}

/* ── Facts table ─────────────────────────────────────────────────────────── */
.facts{width:100%;border-collapse:collapse;font-size:14.5px}
.facts th,.facts td{text-align:left;padding:11px 2px;border-bottom:1px solid var(--line);
  vertical-align:top}
.facts tr:last-child th,.facts tr:last-child td{border-bottom:0}
.facts th{color:var(--ink2);font-weight:500;width:46%;font-family:inherit}
.facts td{color:var(--ink);font-weight:600}

/* ── FAQ inside a page (the standalone .faq section styles the hub's) ───── */
.faq-inline details{border:1px solid var(--line);border-radius:var(--r-field);margin:0 0 10px;
  overflow:hidden}
.faq-inline details:last-child{margin-bottom:0}
.faq-inline summary{cursor:pointer;padding:14px 16px;
  font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-size:15px;font-weight:700;
  color:var(--ink);list-style:none;display:flex;justify-content:space-between;gap:12px;
  align-items:flex-start}
.faq-inline summary::-webkit-details-marker{display:none}
.faq-inline summary::after{content:"+";color:var(--brand);font-size:19px;font-weight:700;
  flex:0 0 auto;line-height:1.2}
.faq-inline details[open] summary::after{content:"\\2212"}
.faq-inline details>div{padding:0 16px 14px;font-size:14.5px;color:var(--ink2);line-height:1.65}

/* ── Desktop floating CTA, the counterpart of the mobile sticky bar ──────── */
.deskcta{display:none}
@media (min-width:640px){
  .deskcta{display:inline-flex;position:fixed;right:20px;bottom:20px;z-index:35;
    box-shadow:0 14px 34px rgb(88 72 200 / .32)}
}
@media print{.deskcta{display:none}}

.tags{display:flex;flex-wrap:wrap;gap:7px;margin:18px 0 0;padding:0;list-style:none}
.tags li{font-size:12px;color:var(--ink2);background:var(--canvas);border:1px solid var(--line);
  padding:4px 11px;border-radius:999px}

/* ── Pager / prev-next ───────────────────────────────────────────────────── */
.pager{display:flex;gap:7px;flex-wrap:wrap;align-items:center;margin:22px 0;padding:0;list-style:none}
.pager a,.pager span{display:block;border:1px solid var(--line);background:var(--card);
  border-radius:12px;padding:9px 14px;font-size:14px;font-weight:600;color:var(--ink2);
  min-width:42px;text-align:center}
.pager a:hover{border-color:var(--brand);color:var(--brand);text-decoration:none}
.pager .cur{background:var(--brand);border-color:var(--brand);color:#fff}
.pager .gap{border:0;background:none;padding:9px 2px;min-width:0}
.nextprev{display:grid;gap:12px;grid-template-columns:1fr;margin:20px 0}
@media (min-width:640px){.nextprev{grid-template-columns:1fr 1fr}}
.nextprev a{background:var(--card);border:1px solid var(--line);border-radius:var(--r-field);
  padding:14px 16px;font-size:14.5px;color:var(--ink);line-height:1.45}
.nextprev a:hover{border-color:rgb(110 79 232 / .4);text-decoration:none}
.nextprev a i{display:block;font-style:normal;font-size:12px;font-weight:700;color:var(--brand);
  margin-bottom:4px;font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif}

/* ── A sibling question shown whole ──────────────────────────────────────── */
ul.minis{list-style:none;margin:0;padding:0;display:grid;gap:16px}
.mini{border:1px solid var(--line);border-radius:var(--r-card);padding:18px;background:var(--card);
  box-shadow:var(--shadow-pill)}
@media (min-width:640px){.mini{padding:22px}}
/* Inside a question page's "More questions" the cards sit on the card already,
   so they step back to the canvas tint instead of stacking two whites. */
.sec-block .mini{background:var(--canvas);box-shadow:none;border-radius:var(--r-field);padding:16px}
.mini-q{font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-size:16px;font-weight:700;
  line-height:1.45;color:var(--ink)}
.mini-q{display:flex;gap:8px;align-items:baseline}
.mini-q .qn{flex:0 0 auto;color:var(--brand);font-variant-numeric:tabular-nums}
/* min-width:0 or a long unbroken stem pushes the number off the row. */
.mini-q .qt{flex:1 1 auto;min-width:0}
.mini-q .l-ta{font-weight:600;font-size:.95em;margin-top:6px;color:var(--ink2)}
/* The paper chip, above the stem — it is context for the question, so it has
   to be read before it, not found afterwards. */
.mini-src{margin:0 0 11px}
.mini-src a{display:inline-flex;align-items:center;gap:7px;padding:4px 11px 4px 9px;
  border-radius:999px;background:var(--brand-soft);color:var(--brand-dark);
  font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-size:12.5px;
  line-height:1.6;border:1px solid transparent}
.mini-src a:hover{border-color:rgb(110 79 232 / .4);text-decoration:none}
.mini-src .k{font-weight:600;opacity:.8}
.mini-src .v{font-weight:800;font-variant-numeric:tabular-nums}
.mini .stem-body{margin:12px 0 0}
.mini-opts{margin:12px 0 0}
.mini-opts li{padding:9px 12px;margin:0 0 6px;font-size:14.5px;background:var(--card);border-width:1px}
.mini-opts li .k{flex:0 0 24px;height:24px;font-size:12px;border-radius:7px}
.mini-opts li .v{font-size:14.5px}
.mini-opts li .v .l-ta{font-size:13.5px}
.mini-go{margin:12px 0 0;font-size:14px;font-weight:600}
.faq-inline summary h3,.faq summary h3{margin:0;font-size:inherit;font-weight:inherit;
  font-family:inherit;color:inherit;letter-spacing:inherit;display:inline}

section.rel{margin:28px 0}
section.rel h2{font-size:18px;margin:0 0 2px}

/* ── Promo panel ─────────────────────────────────────────────────────────── */
.promo{background:linear-gradient(135deg,var(--secondary) 0%,var(--brand-deep) 100%);
  color:#fff;border-radius:var(--r-hero);padding:26px;margin:28px 0;
  box-shadow:0 18px 40px rgb(88 72 200 / .22)}
.promo h2{margin:0 0 8px;font-size:21px;color:#fff;line-height:1.3}
.promo p{margin:0 0 18px;font-size:15px;opacity:.93;max-width:54ch;line-height:1.6}
.promo .btn{background:#fff;color:var(--brand-deep)}
.promo .btn:hover{background:#F4F1F9;filter:none}

/* ── Features, the answer-key pages' four cards ──────────────────────────── */
.features{border-top:1px solid var(--line);background:var(--card)}
.features .shell{padding-top:48px;padding-bottom:48px}
.features h2{text-align:center;font-size:clamp(20px,3vw,25px);margin:0}
.fgrid{display:grid;gap:16px;grid-template-columns:1fr;margin:30px 0 0;padding:0;list-style:none}
@media (min-width:640px){.fgrid{grid-template-columns:1fr 1fr}}
@media (min-width:1024px){.fgrid{grid-template-columns:repeat(4,1fr)}}
.fcard{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);
  padding:20px;box-shadow:var(--shadow-soft)}
.fcard .ico{width:44px;height:44px;border-radius:var(--r-tile);background:var(--brand-soft);
  display:grid;place-items:center;font-size:21px;margin-bottom:12px}
.fcard h3{font-size:16px;margin:0 0 5px}
.fcard p{font-size:14px;color:var(--ink2);margin:0;line-height:1.55}
.fcta{display:flex;justify-content:center;margin-top:30px}

/* ── FAQ ─────────────────────────────────────────────────────────────────── */
.faq{border-top:1px solid var(--line)}
.faq .shell{max-width:768px;padding-top:48px;padding-bottom:48px}
.faq h2{text-align:center;font-size:clamp(20px,3vw,25px);margin:0 0 24px}
.faq details{background:var(--card);border:1px solid var(--line);border-radius:var(--r-field);
  margin:0 0 12px;overflow:hidden}
.faq summary{cursor:pointer;padding:16px 18px;font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;
  font-size:15.5px;font-weight:700;color:var(--ink);list-style:none;display:flex;
  justify-content:space-between;gap:12px;align-items:flex-start}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:"+";color:var(--brand);font-size:20px;font-weight:700;flex:0 0 auto;line-height:1.2}
.faq details[open] summary::after{content:"\\2212"}
.faq details>div{padding:0 18px 16px;font-size:14.5px;color:var(--ink2);line-height:1.65}

/* ── Footer ──────────────────────────────────────────────────────────────── */
footer.site{border-top:1px solid var(--line);background:var(--card)}
footer.site .shell{padding-top:40px;padding-bottom:40px}
.foot-top{display:flex;flex-direction:column;gap:30px}
@media (min-width:640px){.foot-top{flex-direction:row;justify-content:space-between;align-items:flex-start}}
.foot-brand{max-width:26rem}
.foot-brand .row{display:flex;align-items:center;gap:10px}
.foot-brand img{height:32px;width:32px;object-fit:contain}
.foot-brand .nm{font-family:'Plus Jakarta Sans',sans-serif;font-size:14.5px;font-weight:800;color:var(--ink)}
.foot-brand .nm b{color:var(--brand)}
.foot-brand p{margin:12px 0 0;font-size:14px;color:var(--ink2);line-height:1.6}
.foot-follow p.lab{margin:0;font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-size:11.5px;
  font-weight:700;text-transform:uppercase;letter-spacing:.16em;color:var(--ink2)}
.socials{display:flex;gap:10px;margin-top:12px}
.socials a{width:38px;height:38px;border-radius:10px;border:1px solid var(--line);
  display:grid;place-items:center;color:var(--ink2);font-size:15px}
.socials a:hover{border-color:rgb(110 79 232 / .4);background:var(--brand-soft);
  color:var(--brand-dark);text-decoration:none}
.foot-cols{margin:28px 0 0;padding:24px 0 0;border-top:1px solid var(--line);
  display:grid;gap:24px;grid-template-columns:repeat(auto-fill,minmax(180px,1fr))}
.foot-cols p{margin:0 0 8px;font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;
  font-size:14px;font-weight:800;color:var(--ink)}
.foot-cols ul{list-style:none;margin:0;padding:0;display:grid;gap:6px;font-size:13.5px}
.foot-cols a{color:var(--ink2)}

/* ── Home page (/) ───────────────────────────────────────────────────────── */
.home-hero{background:linear-gradient(135deg,#2A1B5C 0%,#3E2A85 100%);color:#fff}
.home-hero .shell{display:flex;flex-wrap:wrap;gap:32px;align-items:center;padding-top:44px;padding-bottom:44px}
.hh-text{flex:999 1 480px;min-width:0}
.hh-text .eyebrow{background:rgb(255 255 255 / .12);color:#E4DEFA}
.hh-text h1{color:#fff;font-size:clamp(28px,5vw,46px);line-height:1.12;margin:16px 0 12px;font-weight:800}
.hh-text h1 .sub{display:block;margin-top:10px;font-size:clamp(17px,2.4vw,22px);line-height:1.35;
  font-weight:700;color:#F2B84B;letter-spacing:-.01em}
.hh-text .lede{color:#E4DEFA;font-size:17px;max-width:60ch;margin:0}
.hh-text .hero-cta .btn-gold{background:#F2B84B;color:#2B1D00}
.hh-text .hero-cta .btn-gold:hover{filter:brightness(1.06)}
.hh-text .hero-cta .btn-line{border-color:rgb(255 255 255 / .7);color:#fff;background:none}
.hh-text .hero-cta .btn-line:hover{background:rgb(255 255 255 / .1)}
.hh-card{flex:1 1 300px;min-width:0;background:#fff;color:var(--ink);border-radius:var(--r-card);
  padding:20px 22px;box-shadow:0 18px 40px rgb(20 10 60 / .35)}
.hh-card>p{margin:0 0 10px;font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-weight:800;font-size:16px}
.hh-card ul{list-style:none;margin:0;padding:0;display:grid;gap:9px;font-size:14.5px}
.hh-card li{display:flex;gap:10px;align-items:flex-start;line-height:1.45}
.hh-card li::before{content:'';flex:0 0 18px;height:18px;margin-top:2px;border-radius:6px;
  background:var(--correct-soft) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23047857' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5 12 5 5L20 7'/%3E%3C/svg%3E") center/12px no-repeat}
.home-stats{background:var(--card);border-bottom:1px solid var(--line)}
.home-stats ul{list-style:none;margin:0 auto;padding-top:16px;padding-bottom:16px;display:flex;flex-wrap:wrap;gap:10px 36px}
.home-stats li{display:flex;align-items:baseline;gap:8px;font-size:14px;color:var(--ink2)}
.home-stats b{font-family:'Plus Jakarta Sans',sans-serif;font-size:22px;font-weight:800;color:#3E2A85}
.boxes{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));margin:0;padding:0;list-style:none}
.boxes>li{display:flex}
.box{flex:1;display:flex;flex-direction:column;gap:8px;background:var(--card);border:1.5px solid var(--line);
  border-radius:var(--r-tile);padding:20px;color:var(--ink);transition:border-color .2s ease,box-shadow .2s ease}
a.box:hover{border-color:var(--brand);box-shadow:var(--shadow-soft);text-decoration:none;color:var(--ink)}
.box .ico{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;background:var(--brand-soft);color:var(--brand-deep)}
.box .ico svg{width:24px;height:24px}
.box b{font-family:'Plus Jakarta Sans','Anek Tamil',sans-serif;font-size:18px;font-weight:800;line-height:1.3}
.box span.d{font-size:14px;color:var(--ink2);line-height:1.5}
.box .go{margin-top:auto;padding-top:6px;font-weight:700;font-size:14px;color:var(--brand)}
.about{margin:44px 0 0;background:var(--ink);color:#fff;border-radius:var(--r-hero);padding:28px;
  display:flex;flex-wrap:wrap;gap:24px}
.about>div{flex:999 1 340px;min-width:0}
.about>ul{flex:1 1 200px;list-style:none;margin:0;padding:0;display:grid;gap:8px;align-content:start}
.about h2{color:#fff;margin:0 0 10px;font-size:24px}
.about p{margin:0;color:#D9D5EA;line-height:1.7}
.about a{color:#C9BDFB}
.sidebox.updates a .lbl{font-weight:600}
.foot-note{margin:18px 0 0;font-size:12.5px;color:var(--ink2);line-height:1.6}

/* ── Sticky mobile bar, like the answer-key pages ────────────────────────── */
.stickybar{position:fixed;inset-inline:0;bottom:0;z-index:40;display:flex;gap:10px;
  border-top:1px solid var(--line);background:rgb(255 255 255 / .96);backdrop-filter:blur(8px);
  padding:11px 16px calc(11px + env(safe-area-inset-bottom))}
.stickybar .btn{flex:1;padding:13px 8px;font-size:13.5px}
@media (min-width:640px){.stickybar{display:none}}
@media (max-width:639px){body{padding-bottom:80px}}

.katex{font-size:1.03em}
@media print{.site-head,.stickybar,.installbar,.promo,.features,.col-side,.faq{display:none}}
`

// ─── Page shell ──────────────────────────────────────────────────────────────

const KATEX_CSS = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css'
const FONTS =
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@600;700;800' +
  '&family=Inter:wght@400;500;600&family=Noto+Sans+Tamil:wght@400;500;600' +
  '&family=Anek+Tamil:wght@600;700&display=swap'

/** Units the footer links to; build.mjs narrows it to what it actually wrote. */
let footerUnits = ALL_UNITS.filter((u) => u.key !== 'general-studies')
export function setFooterUnits(units) {
  footerUnits = units
}

/** The live answer-key pages (SPA routes) and exam notices, newest first. */
const EXAM_UPDATES = [
  ['/tnpsc-group-2-answer-key-2026', 'Group 2 / 2A answer key 2026', 'குரூப் 2 / 2A விடைக்குறிப்பு 2026'],
  ['/tnpsc-group-1-answer-key-2026', 'Group 1 answer key 2026', 'குரூப் 1 விடைக்குறிப்பு 2026'],
  ['/tnpsc-group-4-answer-key-2026', 'Group 4 answer key 2026', 'குரூப் 4 விடைக்குறிப்பு 2026'],
  ['/group-4-notification-2026', 'Group 4 notification 2026', 'குரூப் 4 அறிவிப்பு 2026'],
]
export const examUpdates = () => EXAM_UPDATES.map(([href, e, t]) => ({ href, label: one(e, t) }))

/** Header menus: [label, labelTa, links]. A null link list is a plain link. */
function navGroups() {
  return [
    ['Past papers', 'வினாத்தாள்கள்', [
      [`${BASE}/past-papers/`, 'All papers', 'அனைத்து வினாத்தாள்கள்'],
      [`${BASE}/past-papers/#group-1`, 'Group 1', 'குரூப் 1'],
      [`${BASE}/past-papers/#group-2`, 'Group 2 / 2A', 'குரூப் 2 / 2A'],
      [`${BASE}/past-papers/#group-4`, 'Group 4 / VAO', 'குரூப் 4 / VAO'],
    ]],
    ['Subjects', 'பாடங்கள்', footerUnits.map((u) => [`${BASE}/${u.key}/`, u.en, u.ta ?? u.en])],
    ['Current affairs', 'நடப்பு நிகழ்வுகள்', CA_PATH],
    ['Answer keys', 'விடைக்குறிப்பு', EXAM_UPDATES],
    ['Mock tests', 'மாதிரித் தேர்வுகள்', APP_ENTRY],
  ]
}

const links = (list) => list.map(([h, e, t]) => `<a href="${esc(h)}">${one(e, t)}</a>`).join('')

function mainNav() {
  const items = navGroups().map(([e, t, l]) =>
    typeof l === 'string'
      ? `<a href="${esc(l)}">${one(e, t)}</a>`
      : `<details class="dd"><summary>${one(e, t)}</summary><div class="dd-panel${l.length > 6 ? ' wide' : ''}">${links(l)}</div></details>`,
  )
  return `<nav class="mainnav" aria-label="Main">${items.join('')}</nav>`
}

function mobileNav() {
  const groups = navGroups().map(([e, t, l]) =>
    typeof l === 'string'
      ? `<p class="mh">${one(e, t)}</p><div class="ml"><a href="${esc(l)}">${one(e, t)}</a></div>`
      : `<p class="mh">${one(e, t)}</p><div class="ml">${links(l)}</div>`,
  )
  return `<details class="mnav"><summary aria-label="Menu" title="Menu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></summary>
<nav class="mnav-panel" aria-label="Menu">${groups.join('')}<p class="mh">${one('Search', 'தேடல்')}</p><div class="ml"><a href="${BASE}/search/">${one('Search questions', 'வினாக்களைத் தேடு')}</a></div></nav></details>`
}

// One menu open at a time; outside click or Esc closes. Without JS the
// <details> still open and close on their own.
const NAV_SCRIPT = `<script>(function(){var D=document.querySelectorAll('.dd,.mnav');
function shut(x){D.forEach(function(d){if(d!==x)d.open=false})}
D.forEach(function(d){d.addEventListener('toggle',function(){if(d.open){shut(d);
if(d.classList.contains('mnav')){var h=document.querySelector('.site-head');
document.documentElement.style.setProperty('--mnav-top',h.getBoundingClientRect().bottom+'px')}}})});
document.addEventListener('click',function(e){if(!e.target.closest('.dd,.mnav'))shut(null)});
document.addEventListener('keydown',function(e){if(e.key!=='Escape')return;
D.forEach(function(d){if(d.open){d.open=false;d.querySelector('summary').focus()}})})})()</script>`

/**
 * The language switch. Three states rather than a two-way toggle, because a
 * two-way toggle cannot say which language you are reading when the honest
 * answer is "both" — and "both" has to be the default so that a crawler, and
 * anyone with JavaScript off, still sees the Tamil question text. Each option
 * is written in its own language, since the person who most needs this control
 * is the one who cannot read the other half of it.
 */
const LANG_SWITCH = `<div class="langset" role="group" aria-label="Language / மொழி">
<button type="button" data-lang-set="">Both</button>
<button type="button" data-lang-set="en">English</button>
<button type="button" data-lang-set="ta" lang="ta" class="tamil">தமிழ்</button>
</div>`

/**
 * One script for both the header switch and the first-visit prompt.
 *
 * It reads and writes `tnpsc-landing-lang`, the SAME key
 * src/components/Landing/LandingLangPrompt.tsx uses, so a visitor who chose
 * Tamil on the answer-key page is not asked again here, and a choice made here
 * carries back. A second key records that the question has been put, so
 * choosing "both" — which the landing pages cannot express and therefore store
 * as nothing — does not make the prompt reappear on every page.
 *
 * It runs in <head> so the language is applied before first paint; the prompt
 * itself waits for the body. With JavaScript off, the prompt is never unhidden
 * and both languages stay on the page — which is also what a crawler sees.
 */
// ─── Analytics ───────────────────────────────────────────────────────────────
// The same tags the SPA loads, because since 2026-10-06 the archive's hub IS
// the site's home page and the rest of the tree is its highest-traffic surface
// — without this, the busiest pages on the domain report nothing.
//
// Three things are deliberately copied from index.html rather than simplified:
//
//  1. The tags live inside window.__loadTrackers() and are only ever CALLED,
//     never run inline. That is the DPDP/GDPR shape: processing starts on a
//     decision, not on page load, and a future prompt only has to call this.
//  2. The stored choice uses the SAME key on the SAME origin as the app
//     ('tnpsc:cookie-consent'), so a visitor who decided in the app is not
//     re-decided here, and a decision made here carries into the app. First-time
//     visitors are auto-accepted, which is the product decision recorded in
//     src/lib/cookieConsent.ts — mirrored here so the two cannot drift apart.
//  3. NO <noscript> pixel. It cannot be gated by script, so it would fire ahead
//     of any consent path — and this tree's whole premise is that it reads
//     without JavaScript, which makes a JS-less visitor the normal case here
//     rather than the rounding error index.html could dismiss.
//
// localhost is excluded so `node scripts/qbank/serve.mjs` previews stay out of
// the numbers. Every host this talks to is already allowed by the main domain's
// CSP in deploy/nginx-tnpsc.conf (script-src 'unsafe-inline' covers the snippet
// itself), so shipping this needs no nginx change.
const ANALYTICS = `<script>
window.__loadTrackers=function(){
if(location.hostname==='localhost'||window.__trackersLoaded)return;
window.__trackersLoaded=true;
(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});
var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';
j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;
f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-P4WXHVR8');
(function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s);
})(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','1006796038910199');fbq('track','PageView');};
(function(){var K='tnpsc:cookie-consent',v=null;
try{v=localStorage.getItem(K)}catch(e){}
if(v==='rejected')return;
if(v!=='accepted'){try{localStorage.setItem(K,'accepted')}catch(e){}}
window.__loadTrackers();})();
</script>`

// ─── Install-the-app bar ───────────────────────────────────────────
// The archive's copy of src/components/InstallAppBanner.tsx. The two are
// separate because this tree is built outside Vite and renders no React; keep
// their copy, their dismissal key and their 14-day window in step.
//
// Ships `hidden` and is unhidden by the script, so an iOS visitor (the app is
// Android-only) and anyone who has already dismissed it never see it flash. With
// JavaScript off it simply stays hidden, which is also what a crawler gets.
const INSTALL_BAR = `<div class="installbar" id="installbar" hidden>
<div class="shell row">
<img src="${BASE}/logo-mark.png" alt="" width="28" height="28">
<div class="txt">
<b>${one('Get the TNPSC Mentors app', 'TNPSC Mentors செயலியைப் பெறுங்கள்')}</b>
<span>${one(
  'Practise these questions as timed tests, free on Google Play.',
  'இந்த வினாக்களைத் தேர்வாகப் பரிட்சை செய்யுங்கள், Google Play-இல் இலவசம்.',
)}</span>
</div>
<a class="btn btn-brand" href="${PLAY_STORE_URL}" target="_blank" rel="noopener"
 data-install-cta>${one('Install', 'நிறுவு')}</a>
<button type="button" class="x" data-install-close aria-label="Dismiss / மூடு">&times;</button>
</div>
</div>`

const INSTALL_SCRIPT = `<script>(function(){
var K='tnpsc:installBannerDismissed',W=14*24*60*60*1000;
var bar=document.getElementById('installbar');if(!bar)return;
var ua=navigator.userAgent||'';
if(/iPad|iPhone|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1))return;
try{var at=Number(localStorage.getItem(K));
if(at>0&&Date.now()-at<W)return}catch(e){}
bar.hidden=false;
bar.querySelector('[data-install-close]').addEventListener('click',function(){
bar.hidden=true;try{localStorage.setItem(K,String(Date.now()))}catch(e){}});
bar.querySelector('[data-install-cta]').addEventListener('click',function(){
try{(window.dataLayer=window.dataLayer||[]).push(
{event:'install_app_click',source:'archive_banner',store:'google_play'})}catch(e){}});
})();</script>`

const LANG_SCRIPT = `<script>(function(){try{
var K='tnpsc-landing-lang',A='tnpsc-archive-lang-asked',d=document.documentElement;
var get=function(k){try{return localStorage.getItem(k)}catch(e){return null}};
var set=function(k,v){try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}};
var s=get(K);
if(s==='en'||s==='ta')d.setAttribute('data-lang',s);
var close=function(){var m=document.getElementById('langask');if(m)m.hidden=true;
d.classList.remove('lang-asking')};
var apply=function(v){if(v){d.setAttribute('data-lang',v)}else{d.removeAttribute('data-lang')}
set(K,v||null);set(A,'1');close()};
document.addEventListener('click',function(e){
var b=e.target.closest&&e.target.closest('[data-lang-set]');if(!b)return;
e.preventDefault();apply(b.getAttribute('data-lang-set'));});
document.addEventListener('keydown',function(e){
if(e.key==='Escape'&&d.classList.contains('lang-asking'))apply('');});
var start=function(){
if(s==='en'||s==='ta')return;if(get(A)==='1')return;
var m=document.getElementById('langask');if(!m)return;
m.hidden=false;d.classList.add('lang-asking');};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
}catch(e){}})();</script>`

/**
 * Give a signed-in reader the explanation they signed in for.
 *
 * The page ships WITHOUT the explanation — that stays true: a crawler, and
 * anyone logged out, sees exactly what this file contains. A reader with a
 * session fetches the text and the page swaps the sign-up card for it, so the
 * account is worth something the moment it exists.
 *
 * It only asks the API when the parent-domain hint cookie says a session may
 * exist (HINT_COOKIE in server/src/routes/auth.ts), so anonymous readers cost
 * nothing and never touch the auth rate limiter.
 *
 * Everything goes in through textContent, never innerHTML. This is text from
 * an API being written into a page on the main domain; italics are not worth
 * an XSS. The cost is that LaTeX in an explanation shows as its source — rare
 * outside aptitude, and better than a hole.
 */
const UNLOCK_SCRIPT = `<script>(function(){try{
var P=document.getElementById('exp-locked');if(!P)return;
var ID=P.getAttribute('data-qid');if(!ID)return;
if(!/(^|; )tnpsc_has_session=1/.test(document.cookie))return;
var API=${JSON.stringify(APP_ORIGIN)};
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;}
function pair(k){var w=el('span','l-en',P.getAttribute('data-'+k)||'');
  var v=P.getAttribute('data-'+k+'-ta');var f=document.createDocumentFragment();f.appendChild(w);
  if(v){var t=el('span','l-ta tamil',v);t.lang='ta';f.appendChild(t);}return f;}
function paras(host,txt){String(txt).split(/\\n\\s*\\n/).forEach(function(p){
  p=p.replace(/\\s+/g,' ').trim();if(p)host.appendChild(el('p',null,p));});}
function show(d){
  if(!d||(!d.explanation&&!d.explanation_ta))return;
  var box=el('section','exp exp-open');box.id='explanation';
  var h=el('h2');h.appendChild(pair('h'));box.appendChild(h);
  if(d.explanation){var e=el('div','l-en');paras(e,d.explanation);box.appendChild(e);}
  if(d.explanation_ta){var t=el('div','l-ta tamil');t.lang='ta';paras(t,d.explanation_ta);box.appendChild(t);}
  var ww=d.why_wrong;
  if(ww&&typeof ww==='object'){
    var keys=Object.keys(ww).filter(function(k){return ww[k];}).sort();
    if(keys.length){
      var h3=el('h3');h3.appendChild(pair('wh'));box.appendChild(h3);
      var ul=el('ul','why');
      keys.forEach(function(k){var li=el('li');li.appendChild(el('b',null,'('+k+') '));
        li.appendChild(document.createTextNode(String(ww[k]).replace(/\\s+/g,' ').trim()));ul.appendChild(li);});
      box.appendChild(ul);
    }
  }
  if(d.explanation_video_url){
    var a=el('a','exp-video');a.appendChild(pair('vid'));
    a.href=d.explanation_video_url;a.rel='noopener';a.target='_blank';box.appendChild(a);
  }
  P.parentNode.replaceChild(box,P);
}
fetch(API+'/api/auth/refresh',{method:'POST',credentials:'include',
  headers:{'Content-Type':'application/json'},body:'{}'})
 .then(function(r){return r.ok?r.json():null;})
 .then(function(s){if(!s||!s.access_token)return null;
   return fetch(API+'/api/questions/archive-explanation?id='+encodeURIComponent(ID),
     {headers:{Authorization:'Bearer '+s.access_token}}).then(function(r){return r.ok?r.json():null;});})
 .then(show).catch(function(){});
}catch(e){}})();<\/script>`

/** The prompt's markup. Hidden until the script decides it is needed. */
const LANG_PROMPT = `<div class="langask" id="langask" hidden role="dialog" aria-modal="true" aria-labelledby="langask-title">
<div class="card">
<div class="brandrow"><img src="${BASE}/logo-mark.png" alt="" width="48" height="48">
<p>TNPSC <b>Mentors</b></p></div>
<h2 id="langask-title">
<span class="ta tamil" lang="ta">மொழியைத் தேர்ந்தெடுக்கவும்</span>
<span class="en">Select your language</span>
</h2>
<div class="opts">
<button type="button" class="ta-btn tamil" lang="ta" data-lang-set="ta">தமிழ்<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
<button type="button" class="en-btn" lang="en" data-lang-set="en">English<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
</div>
<button type="button" class="both" data-lang-set="">Show both · <span class="tamil" lang="ta">இரண்டையும் காட்டு</span></button>
</div>
</div>`

/** The four things the app does, worded as the answer-key pages word them. */
const FEATURES = [
  {
    icon: '⏱️',
    en: ['Mock Tests', 'Full-length timed tests that feel like the real exam hall.'],
    ta: ['மாதிரித் தேர்வுகள்', 'உண்மையான தேர்வு அறை போன்ற நேரக் கட்டுப்பாட்டுத் தேர்வுகள்.'],
  },
  {
    icon: '📋',
    en: ['Previous Year Questions', 'Group 1, 2 & 4 papers, with an explanation for every answer.'],
    ta: ['முந்தைய ஆண்டு வினாக்கள்', 'குரூப் 1, 2 & 4: ஒவ்வொரு விடைக்கும் விளக்கத்துடன்.'],
  },
  {
    icon: '📰',
    en: ['Daily Current Affairs', 'A short test on the latest news every day.'],
    ta: ['தினசரி நடப்பு நிகழ்வுகள்', 'தினமும் ஒரு சிறிய தேர்வு.'],
  },
  {
    icon: '📚',
    en: ['Study Materials', 'Videos, infographics and PDFs picked by our team.'],
    ta: ['படிப்புப் பொருட்கள்', 'எங்கள் குழு தேர்ந்தெடுத்த Videos, Infographics, PDFs.'],
  },
]

function featuresSection() {
  return `<section class="features" id="app">
<div class="shell">
<h2>${both('Everything else is in the app', 'மற்ற அனைத்தும் App-ல் உள்ளது')}</h2>
<ul class="fgrid">
${FEATURES.map(
    (f) => `<li class="fcard">
<div class="ico" aria-hidden="true">${f.icon}</div>
<h3>${both(f.en[0], f.ta[0])}</h3>
<p>${both(f.en[1], f.ta[1])}</p>
</li>`,
  ).join('')}
</ul>
<div class="fcta"><a class="btn btn-brand btn-lg" href="${esc(APP_REGISTER)}">${one(
    'Create a free account',
    'இலவசக் கணக்கு தொடங்குங்க',
  )} →</a></div>
</div>
</section>`
}

/** The public current-affairs tree (scripts/ca-archive). Linked from both trees' chrome. */
export const CA_PATH = '/current-affairs/'

const PYQ_NOTE = [
  'Questions and answers are reproduced from TNPSC’s published previous-year papers for study purposes. The explanations are ours.',
  'வினாக்களும் விடைகளும் TNPSC வெளியிட்ட முந்தைய ஆண்டு வினாத்தாள்களிலிருந்து படிப்பு நோக்கத்திற்காக எடுக்கப்பட்டவை. விளக்கங்கள் எங்களுடையவை.',
]

function footer(note = PYQ_NOTE) {
  return `<footer class="site">
<div class="shell">
<div class="foot-top">
<div class="foot-brand">
<div class="row"><img src="${BASE}/logo-mark.png" alt="" width="32" height="32">
<span class="nm">TNPSC <b>Mentors</b></span></div>
<p>${both(
    'TNPSC Group 1, Group 2 / 2A and Group 4 preparation, in Tamil and English.',
    'TNPSC குரூப் 1, குரூப் 2 / 2A, குரூப் 4 தேர்வுப் பயிற்சி, தமிழிலும் ஆங்கிலத்திலும்.',
  )}</p>
</div>
<div class="foot-follow">
<p class="lab">${one('Follow us', 'எங்களைப் பின்தொடருங்க')}</p>
<div class="socials">
<a href="${YOUTUBE_URL}" target="_blank" rel="noopener" aria-label="YouTube" title="YouTube">▶</a>
<a href="${INSTAGRAM_URL}" target="_blank" rel="noopener" aria-label="Instagram" title="Instagram">◎</a>
<a href="${TELEGRAM_URL}" target="_blank" rel="noopener" aria-label="Telegram" title="Telegram">✈</a>
<a href="${FACEBOOK_URL}" target="_blank" rel="noopener" aria-label="Facebook" title="Facebook">f</a>
</div>
</div>
</div>
<nav class="foot-cols" aria-label="Site">
${[
    ['Practice', 'பயிற்சி', [
      [HUB_PATH, 'Home', 'முகப்பு'],
      [`${BASE}/past-papers/`, 'Previous year papers', 'முந்தைய வினாத்தாள்கள்'],
      [`${BASE}/search/`, 'Search questions', 'வினாக்களைத் தேடு'],
      [APP_ENTRY, 'Mock tests and test series', 'மாதிரித் தேர்வுகள்'],
    ]],
    ['Subjects', 'பாடங்கள்', footerUnits.map((u) => [`${BASE}/${u.key}/`, u.en, u.ta ?? u.en])],
    ['Current affairs and exams', 'நடப்பு நிகழ்வுகள், தேர்வுகள்', [[CA_PATH, 'Daily current affairs', 'தினசரி நடப்பு நிகழ்வுகள்'], ...EXAM_UPDATES]],
    [BRAND, BRAND, [
      [APP_REGISTER, 'Create a free account', 'இலவசக் கணக்கு'],
      [PLAY_STORE_URL, 'Android app', 'Android செயலி'],
      ['/privacy', 'Privacy policy', 'தனியுரிமைக் கொள்கை'],
      ['/refund-policy', 'Refund policy', 'பணத்திருப்பக் கொள்கை'],
    ]],
  ]
    .map(([e, t, l]) => `<div><p>${one(e, t)}</p><ul>${l.map(([h, le, lt]) => `<li><a href="${esc(h)}">${one(le, lt)}</a></li>`).join('')}</ul></div>`)
    .join('\n')}
</nav>
<p class="foot-note">© 2026 ${esc(BRAND)} · ${both(note[0], note[1])}</p>
</div>
</footer>`
}

/**
 * @param {object} o
 * @param {string} o.title       full <title>
 * @param {string} o.description meta description
 * @param {string} o.path        absolute path, e.g. '/questions/indian-polity/'
 * @param {string} o.body        the main column's HTML
 * @param {Array}  [o.crumbs]    [{name, path}] — last one is the current page
 * @param {Array}  [o.jsonLd]    extra JSON-LD objects
 * @param {Array}  [o.sidebar]   [{title, items:[{href,label,active}]}]
 * @param {string} [o.faq]       FAQ section HTML, placed after the features
 * @param {boolean}[o.math]      link KaTeX's stylesheet
 * @param {object} [o.sticky]    {href,label,labelTa} for the mobile bar's left button
 * @param {boolean}[o.noindex]
 * @param {string} [o.prev] @param {string} [o.next]
 * @param {string} [o.css]       stylesheet href (the CA tree ships its own)
 * @param {string[]}[o.footNote] [en, ta] footer source note
 * @param {string} [o.ogAlt]     og:image:alt
 */
export function page(o) {
  const url = ORIGIN + o.path
  const crumbs = o.crumbs ?? []
  const ld = []
  if (crumbs.length > 1) {
    ld.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((c, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: c.name,
        item: ORIGIN + c.path,
      })),
    })
  }
  ld.push(...(o.jsonLd ?? []))

  const sidebar = (o.sidebar ?? [])
    .filter((b) => b.items?.length)
    .map(
      (b) => `<div class="sidebox">
<p>${b.title}</p>
<ul>${b.items
        .map(
          (it) =>
            `<li><a href="${esc(it.href)}"${it.active ? ' aria-current="page"' : ''}>` +
            `<span class="lbl">${it.label}</span>` +
            `<span class="go" aria-hidden="true">${it.count ?? (it.active ? '' : '→')}</span></a></li>`,
        )
        .join('')}</ul>
</div>`,
    )
    .join('')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
<link rel="canonical" href="${esc(url)}">
<meta name="robots" content="${o.noindex ? 'noindex,follow' : 'index,follow,max-snippet:-1,max-image-preview:large'}">
${o.prev ? `<link rel="prev" href="${esc(ORIGIN + o.prev)}">\n` : ''}${o.next ? `<link rel="next" href="${esc(ORIGIN + o.next)}">\n` : ''}<meta property="og:type" content="article">
<meta property="og:site_name" content="${esc(BRAND)}">
<meta property="og:title" content="${esc(plain(o.title, 95))}">
<meta property="og:description" content="${esc(plain(o.description, 200))}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:locale" content="en_IN">
<meta property="og:locale:alternate" content="ta_IN">
<meta property="og:image" content="${ORIGIN}${BASE}/social.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(o.ogAlt ?? `${BRAND}: TNPSC previous year questions with answers`)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#6E4FE8">
<link rel="icon" type="image/png" href="${BASE}/logo-mark.png">
<link rel="apple-touch-icon" href="${BASE}/logo-mark.png">
${ANALYTICS}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="${o.css ?? `${BASE}/archive.css`}">
${o.math ? `<link rel="stylesheet" href="${KATEX_CSS}" crossorigin="anonymous">\n` : ''}<script type="application/ld+json">${JSON.stringify(ld.length === 1 ? ld[0] : ld).replace(/</g, '\\u003c')}</script>
${LANG_SCRIPT}
</head>
<body id="top">
${INSTALL_BAR}
<header class="site-head"><div class="shell row">
<a class="brand" href="${HUB_PATH}" aria-label="${esc(BRAND)}">
<img src="${BASE}/logo-mark.png" alt="" width="36" height="36">
<span class="nm">TNPSC <b>Mentors</b></span>
</a>
${mainNav()}
<div class="head-actions">
${mobileNav()}
<a class="btn btn-ghost srch" href="${BASE}/search/" aria-label="Search questions" title="Search questions"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4.2-4.2"/></svg></a>
${LANG_SWITCH}
<a class="btn btn-ghost login" href="${esc(APP_ENTRY)}">${one('Log in', 'உள்நுழை')}</a>
<a class="btn btn-brand" href="${esc(APP_REGISTER)}">${one('Free account', 'இலவசக் கணக்கு')}</a>
</div>
</div></header>
${crumbs.length
      ? `<div class="shell crumbs">${crumbs
          .map((c, i) =>
            i === crumbs.length - 1
              ? `<span class="here" title="${esc(c.name)}">${esc(c.name)}</span>`
              : `<a href="${esc(c.path)}">${esc(c.name)}</a>`,
          )
          .join('')}</div>`
      : ''}
${o.top ?? ''}
<main class="shell layout">
<div class="col-main">
${o.body}
</div>
${sidebar ? `<aside class="col-side">${sidebar}</aside>` : ''}
</main>
${featuresSection()}
${o.faq ?? ''}
${footer(o.footNote)}
${LANG_PROMPT}
<div class="stickybar">
<a class="btn btn-ghost" href="${esc(o.sticky?.href ?? `${BASE}/past-papers/`)}">${one(
    o.sticky?.label ?? 'Past papers',
    o.sticky?.labelTa ?? 'வினாத்தாள்கள்',
  )}</a>
<a class="btn btn-brand" href="${esc(APP_REGISTER)}">${one('Free account', 'இலவசக் கணக்கு')}</a>
</div>
<a class="btn btn-brand btn-lg deskcta" href="${esc(APP_REGISTER)}">${o.body.includes('id="exp-locked"')
    ? one('Unlock all explanations for free', 'எல்லா விளக்கங்களும் இலவசம்')
    : one('Practise as timed tests, free', 'நேரக் கட்டுப்பாட்டுத் தேர்வாக எழுதுங்க, இலவசம்')}</a>
${INSTALL_SCRIPT}
${NAV_SCRIPT}
${AUTH_FROM_SCRIPT}
${o.body.includes('id="exp-locked"') ? UNLOCK_SCRIPT : ''}
</body>
</html>
`
}

// ─── One question, as an article ─────────────────────────────────────────────

const LETTERS = ['A', 'B', 'C', 'D', 'E']

/** The option letters a row actually has, in order. */
export function optionsOf(q) {
  return LETTERS.filter((L) => {
    const v = q[`option_${L.toLowerCase()}`]
    return v != null && String(v).trim() !== ''
  })
}

function optionImages(q) {
  const raw = q.option_images
  if (!raw || typeof raw !== 'object') return {}
  return raw
}

function figures(q) {
  const raw = q.images
  if (Array.isArray(raw)) return raw.filter((s) => typeof s === 'string' && s)
  return []
}

/**
 * The question itself. `heading` renders the stem as the page's <h1> on a
 * question page, and as a plain div when the article is one of several in a
 * list — a page must have exactly one h1 for the stem to read as its subject.
 */
/**
 * The question itself: stem, figures, options, and which one is right. The
 * explanation, the details table and the FAQ are separate sections with their
 * own headings, so each can be named in the contents box at the top of the
 * page and linked to directly from a search result.
 */
export function questionCard(q, { heading = true } = {}) {
  const letters = optionsOf(q)
  const correct = String(q.correct_answer ?? '').trim().toUpperCase()
  const optImgs = optionImages(q)
  const figs = figures(q)

  // A match table, a statement list or an assertion/reason pair cannot live
  // inside an <h1>, so the stem is split: the question sentence heads the page
  // and its structure follows as a sibling. See stemfmt.mjs.
  const fEn = stemHtml(q.question_text, mathText)
  const fTa = q.question_text_ta ? stemHtml(q.question_text_ta, mathText, 'ta') : null
  // Both languages live inside the one h1, so a visitor who switches to Tamil
  // still has a visible heading and the page still has exactly one.
  const stemInner =
    en(fEn.lead || mathText(plain(q.question_text, 140))) + (fTa ? ta(fTa.lead) : '')
  const stem = heading ? `<h1>${stemInner}</h1>` : `<div class="stem">${stemInner}</div>`
  const structure =
    fEn.body || fTa?.body
      ? `<div class="stem-body">${fEn.body ? enBlock(fEn.body) : ''}${
          fTa?.body ? taBlock(fTa.body) : ''
        }</div>`
      : ''

  const figLabel = plain(q.question_text, 110)
  const figsHtml = figs.length
    ? `<div class="figs">${figs
        .map(
          (src, i) =>
            `<img src="${esc(src)}" alt="${esc(
              figs.length > 1 ? `Figure ${i + 1} — ${figLabel}` : figLabel,
            )}" loading="lazy" decoding="async">`,
        )
        .join('')}</div>`
    : ''

  const opts = letters
    .map((L) => {
      const e = q[`option_${L.toLowerCase()}`]
      const t = q[`option_${L.toLowerCase()}_ta`]
      const img = optImgs[L] ?? optImgs[L.toLowerCase()]
      const isOk = L === correct
      return `<li class="${isOk ? 'ok' : ''}">
<span class="k" aria-hidden="true">${L}</span>
<span class="v">${en(mathText(e))}${t ? ta(mathText(t)) : ''}${
        img ? `<img class="opt-img" src="${esc(img)}" alt="Option ${L}" loading="lazy" decoding="async">` : ''
      }</span>
${isOk ? '<span class="tick" aria-label="Correct answer">✓</span>' : ''}
</li>`
    })
    .join('')

  const correctText = plain(q[`option_${correct.toLowerCase()}`] ?? '')
  const correctTextTa = plain(q[`option_${correct.toLowerCase()}_ta`] ?? '')
  const verdict = correct
    ? `<div class="verdict">
<span class="big" aria-hidden="true">${esc(correct)}</span>
<span>
<span class="lab">${one('Correct answer', 'சரியான விடை')}</span>
<span class="val">${
        correctText
          ? en(esc(plain(correctText, 160))) + (correctTextTa ? ta(esc(plain(correctTextTa, 160))) : '')
          : esc(correct)
      }</span>
</span>
</div>`
    : ''

  return `<article class="q">
${stem}
${structure}
${figsHtml}
<ol class="opts">
${opts}
</ol>
${verdict}
</article>`
}

/**
 * A contents box, the way every page that wants jump-links in a search result
 * has one. It only earns its place when the page really is several sections
 * long, which is why the question page was broken into named parts first
 * rather than given a box listing one thing.
 */
export function toc(items) {
  if (items.length < 3) return ''
  return `<nav class="toc" aria-label="On this page">
<p class="lab">${one('On this page', 'இந்தப் பக்கத்தில்')}</p>
<ol>${items.map((i) => `<li><a href="#${esc(i.id)}">${i.label}</a></li>`).join('')}</ol>
</nav>`
}

/**
 * "This exact question has come before."
 *
 * Only ~1.6% of the archive is a genuine cross-paper repeat, so this is absent
 * from almost every page — which is the point. When it IS there it is the
 * strongest possible signal that a question is worth memorising, and it would
 * be worthless if every page claimed it.
 */
export function repeatNotice(siblings, self) {
  const others = siblings.filter((q) => q.id !== self.id && q._paper)
  if (!others.length) return ''
  const seen = new Set()
  const links = others
    .filter((q) => {
      const k = q._paper.path
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .map((q) => `<a href="${esc(q._path)}">${esc(q._paper.label)} ${esc(String(q._paper.year))}</a>`)
  if (!links.length) return ''
  return `<section class="repeat" id="repeat">
<p class="r-lab"><span aria-hidden="true">⟳</span> ${one('Asked more than once', 'ஒன்றுக்கு மேற்பட்ட முறை')}</p>
<p>${en(
    `This question has also been asked in ${links.length === 1 ? 'another paper' : `${n(links.length)} other papers`}. That makes it one to know.`,
  )}${ta('இதே வினா வேறு வினாத்தாள்களிலும் கேட்கப்பட்டுள்ளது. இது முக்கியமானது.')}</p>
<p class="r-links">${links.join('')}</p>
</section>`
}

/**
 * The answer, spelled out as a sentence.
 *
 * The options list already marks it, but a list is not a sentence, and
 * "what is the answer to <question>" is the query this page has to win. So the
 * answer also exists as prose under a heading that asks the question back —
 * the shape that matches how people type it.
 */
export function answerSection(q) {
  const correct = String(q.correct_answer ?? '').trim().toUpperCase()
  if (!correct) return ''
  const text = plain(q[`option_${correct.toLowerCase()}`] ?? '')
  const textTa = plain(q[`option_${correct.toLowerCase()}_ta`] ?? '')
  return `<section class="sec-block" id="answer">
<h2>${one('What is the correct answer?', 'சரியான விடை என்ன?')}</h2>
<p class="answer-line">${en(
    `The correct answer is <b>(${esc(correct)})${text ? ` ${esc(text)}` : ''}</b>.`,
  )}${
    textTa
      ? ta(`சரியான விடை <b>(${esc(correct)}) ${esc(textTa)}</b>.`)
      : ta(`சரியான விடை <b>(${esc(correct)})</b>.`)
  }</p>
</section>`
}

/** The explanation, under a heading that asks why rather than announcing a noun. */
export function explanationSection(q, { gate = true } = {}) {
  const letters = optionsOf(q)
  const correct = String(q.correct_answer ?? '').trim().toUpperCase()
  const inner = gate ? lockedExplanation(q, correct, letters) : openExplanation(q, correct, letters)
  if (!inner) return ''
  return `<section class="sec-block" id="explanation">
<h2>${one(`Why is (${correct}) the correct answer?`, `(${correct}) ஏன் சரியான விடை?`)}</h2>
${inner}
</section>`
}

/**
 * One more question, whole: its stem in both languages, its options, and which
 * one is right — not a truncated link to it.
 *
 * The pages that win this kind of search carry several complete questions, not
 * one question and a list of links. A reader who got their answer at the top of
 * the page will read two or three more if they are actually there.
 *
 * THREE of them, not the six the link list used to carry, and that number is a
 * judgement rather than a layout choice. Every sibling shown here also has a
 * page of its own, so its wording now appears in more than one place; the more
 * pages it is repeated across, the likelier Google is to rank a sibling's page
 * for a query that belongs to this one. Three keeps the page substantial while
 * leaving the primary question unmistakable — it alone holds the <h1>, the
 * title, the meta description and the Quiz markup.
 */
export function miniQuestion(q, { num, source } = {}) {
  const letters = optionsOf(q)
  const correct = String(q.correct_answer ?? '').trim().toUpperCase()
  const f = stemHtml(q.question_text, mathText)
  const fTa = q.question_text_ta ? stemHtml(q.question_text_ta, mathText, 'ta') : null

  const opts = letters
    .map((L) => {
      const e = q[`option_${L.toLowerCase()}`]
      const t = q[`option_${L.toLowerCase()}_ta`]
      const isOk = L === correct
      return `<li class="${isOk ? 'ok' : ''}"><span class="k" aria-hidden="true">${L}</span>` +
        `<span class="v">${en(mathText(e))}${t ? ta(mathText(t)) : ''}</span>` +
        `${isOk ? '<span class="tick" aria-label="Correct answer">✓</span>' : ''}</li>`
    })
    .join('')

  const structure =
    f.body || fTa?.body
      ? `<div class="stem-body">${f.body ? enBlock(f.body) : ''}${fTa?.body ? taBlock(fTa.body) : ''}</div>`
      : ''

  // Which exam, which year. A paper page does not need this — the page IS
  // the answer — but a subject page, a topic page and the siblings under a
  // question all mix papers freely, and there "where is this from" is the first
  // thing a reader wants about a question they did not choose: a 2013 Group 4
  // question and a 2026 Group 1 one are worth very different amounts of their
  // afternoon. The chip is the link to the paper, so the claim is checkable in
  // one tap rather than asserted.
  const src =
    source && q._paper
      ? `<p class="mini-src"><a href="${esc(q._paper.path)}">` +
        `<span class="k">${one('Asked in', 'கேட்கப்பட்டது')}</span>` +
        `<span class="v">${one(
          `TNPSC ${q._paper.label} · ${q._paper.year}`,
          `TNPSC ${q._paper.labelTa ?? q._paper.label} · ${q._paper.year}`,
        )}</span></a></p>`
      : ''

  return `<li class="mini">
${src}<div class="mini-q">${num ? `<span class="qn">${esc(String(num))}.</span>` : ''}<span class="qt">${en(
    f.lead,
  )}${fTa ? ta(fTa.lead) : ''}</span></div>
${structure}
<ol class="opts mini-opts">${opts}</ol>
<p class="mini-go"><a href="${esc(q._path)}">${one(
    'See the full explanation',
    'முழு விளக்கத்தைப் பாருங்க',
  )} →</a></p>
</li>`
}

/**
 * A short FAQ built from this question's own facts.
 *
 * Every answer here is derived from the row — the keyed answer, the paper, the
 * year — so no two pages carry the same words and nothing is invented. That is
 * the difference between this and the FAQ boilerplate that content farms paste
 * onto every page: it is unique text that happens to be shaped like the
 * questions people actually type.
 *
 * It carries FAQPage markup. Be honest about what that buys: since August 2023
 * Google shows FAQ rich results only for government and health sites, so this
 * will not draw a rich result. It is here because the on-page text matches real
 * queries, which is the part that still works.
 */
export function questionFaq(q, { paper, unit } = {}) {
  const correct = String(q.correct_answer ?? '').trim().toUpperCase()
  const answerText = plain(q[`option_${correct.toLowerCase()}`] ?? '')
  const stem = plain(q.question_text, 120)
  const items = []

  if (correct) {
    items.push({
      q: `What is the answer to "${stem}"?`,
      qTa: 'இந்த வினாவின் சரியான விடை என்ன?',
      a: `The correct answer is <b>(${esc(correct)})${answerText ? ` ${esc(answerText)}` : ''}</b>.`,
      aTa: `சரியான விடை <b>(${esc(correct)})</b>.`,
    })
  }
  if (paper) {
    items.push({
      q: 'Which exam was this question asked in?',
      qTa: 'இந்த வினா எந்தத் தேர்வில் கேட்கப்பட்டது?',
      a: `It was asked in the <a href="${esc(paper.path)}">TNPSC ${esc(paper.label)} ${paper.year}</a> paper. ` +
        `Every question from that paper is on this site, with its answer.`,
      aTa: `<a href="${esc(paper.path)}">TNPSC ${esc(paper.label)} ${paper.year}</a> வினாத்தாளில். ` +
        `அந்த வினாத்தாளின் ஒவ்வொரு வினாவும் விடையுடன் இங்கே உள்ளது.`,
    })
  }
  if (unit) {
    items.push({
      q: `Which subject does this question belong to?`,
      qTa: 'இந்த வினா எந்தப் பாடத்தைச் சேர்ந்தது?',
      a:
        `<a href="${esc(unit.path)}">${esc(unit.en)}</a>` +
        (unit.weight
          ? ` — which carries ${unit.weight} of the 200 questions in the TNPSC Group 1 2026 preliminary paper.`
          : '.'),
      aTa:
        `<a href="${esc(unit.path)}">${esc(unit.ta)}</a>` +
        (unit.weight ? ` — குரூப் 1 2026 முதல்நிலைத் தேர்வின் 200 வினாக்களில் ${unit.weight}.` : '.'),
    })
  }
  items.push({
    q: 'Can I practise questions like this as a test?',
    qTa: 'இதுபோன்ற வினாக்களைத் தேர்வாக எழுதலாமா?',
    a:
      `Yes. A free ${BRAND} account lets you write every previous-year paper here as a timed test, ` +
      `and tracks your score and your weak topics.`,
    aTa:
      `ஆம். இலவச ${BRAND} கணக்கில் இங்குள்ள ஒவ்வொரு முந்தைய ஆண்டு வினாத்தாளையும் நேரக் கட்டுப்பாட்டுத் ` +
      `தேர்வாக எழுதலாம்; உங்கள் மதிப்பெண்ணும் பலவீனமான பகுதிகளும் கண்காணிக்கப்படும்.`,
  })

  return inlineFaq(items)
}

/** A question page's FAQ block + FAQPage markup from [{q, qTa, a, aTa}] (a/aTa are HTML). */
export function inlineFaq(items) {
  return {
    html: `<section class="sec-block faq-inline" id="faq">
<h2>${one('Frequently asked questions', 'அடிக்கடி கேட்கப்படும் கேள்விகள்')}</h2>
${items
      .map(
        (f) => `<details>
<summary><h3>${en(esc(f.q))}${ta(esc(f.qTa))}</h3></summary>
<div>${en(f.a)}${ta(f.aTa)}</div>
</details>`,
      )
      .join('')}
</section>`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: items.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: plain(f.a.replace(/<[^>]+>/g, ' ')) },
      })),
    },
  }
}

/** The explanation in full. Only reachable with the gate deliberately off. */
function openExplanation(q, correct, letters) {
  const ww = q.why_wrong && typeof q.why_wrong === 'object' ? q.why_wrong : null
  const whyHtml = ww
    ? (() => {
        const items = letters
          .filter((L) => L !== correct && ww[L])
          .map((L) => `<li><b>${esc(L)}</b>: ${mathText(String(ww[L]).replace(/\s+[–—]\s+/g, ': '))}</li>`)
        return items.length ? `<ul class="why">${items.join('')}</ul>` : ''
      })()
    : ''
  const expEn = prose(q.explanation)
  const expTa = q.explanation_ta ? `<div class="exp-ta l-ta tamil" lang="ta">${prose(q.explanation_ta)}</div>` : ''
  if (!expEn && !expTa && !whyHtml) return ''
  // l-en / l-ta: the language switch hides the other half, as everywhere else on the page.
  return `<section class="exp">${expEn || whyHtml ? `<div class="l-en">${expEn}${whyHtml}</div>` : ''}${expTa}</section>`
}

/**
 * The explanation, locked.
 *
 * The question and its correct answer are TNPSC's own published material and go
 * out in full. The explanation is ours, and it is what a subscription buys, so
 * this is the trade: the answer for free, the reasoning for a sign-up.
 *
 * Note what this does NOT do. It does not write the full explanation into the
 * page and hide it with CSS. A blur over real text is undone by View Source, by
 * Reader mode, or by any of the dozen extensions that strip filters — the paid
 * asset would be a right-click away, and serving a crawler text that a visitor
 * cannot read is exactly the cloaking Google penalises. The bars below are
 * decorative; the sentences they stand in for are not in the HTML at all.
 *
 * The OPENING of the explanation is different, and it is printed in full above
 * the gate: real text, in the markup, shown to every visitor and every crawler
 * alike. See `excerpt` for why that line had to move. It is given away, not
 * leaked — there is no version of the page where those words are hidden.
 *
 * The rest of what is said is true and comes from metadata rather than content:
 * how many wrong options we can account for, and whether a Tamil version
 * exists. That is an honest advertisement for what is behind the door.
 */
function lockedExplanation(q, correct, letters) {
  const ww = q.why_wrong && typeof q.why_wrong === 'object' ? q.why_wrong : null
  const wrongCount = ww ? letters.filter((L) => L !== correct && ww[L]).length : 0
  const hasEn = !!plain(q.explanation)
  const hasTa = !!plain(q.explanation_ta)
  // Nothing to withhold means nothing to advertise — don't promise a page we
  // cannot deliver once they have signed up.
  if (!hasEn && !hasTa && !wrongCount) return ''

  // The given-away opening. Tamil gets a shorter one: it is there so the Tamil
  // wording of the reasoning is indexable too, not to reproduce the English.
  const lede = excerpt(q.explanation)
  const ledeTa = hasTa ? excerpt(q.explanation_ta, { max: 240 }) : { text: '', truncated: false }
  // A Tamil "English" explanation belongs in the Tamil slot — unless Tamil is
  // already filled from its own column, in which case showing it twice helps
  // nobody and the misfiled copy is simply dropped.
  const ledeMisfiled = !!lede.text && isTamil(lede.text)
  const ledeEnHtml = ledeMisfiled ? '' : lede.text ? en(`<p>${mathText(lede.text)}</p>`) : ''
  const ledeTaText = ledeTa.text || (ledeMisfiled ? lede.text : '')
  const ledeTaHtml = ledeTaText ? ta(`<p>${mathText(ledeTaText)}</p>`) : ''
  const ledeHtml =
    ledeEnHtml || ledeTaHtml ? `<div class="exp-lede">${ledeEnHtml}${ledeTaHtml}</div>` : ''

  const perks = []
  // With the opening now printed above, "the explanation" is no longer what is
  // being offered — the REST of it is. Promise that instead, or the gate is
  // selling something the visitor has just finished reading.
  if (hasEn && lede.truncated) {
    perks.push([
      `The rest of why <b>${esc(correct)}</b> is right, step by step`,
      `<b>${esc(correct)}</b> ஏன் சரி என்பதற்கான முழு விளக்கம்`,
    ])
  } else if (hasEn && !lede.text) {
    perks.push([
      `Why <b>${esc(correct)}</b> is right, explained step by step`,
      `<b>${esc(correct)}</b> ஏன் சரி என்பதற்கான முழு விளக்கம்`,
    ])
  }
  if (wrongCount) {
    perks.push([
      `Why ${wrongCount === 1 ? 'the other option is' : `each of the other ${wrongCount} options is`} wrong`,
      `மற்ற ${wrongCount} விடைகள் ஏன் தவறு என்பதும்`,
    ])
  }
  if (hasTa) {
    perks.push(
      ledeTa.truncated
        ? ['The same explanation in Tamil, in full', 'அதே விளக்கம் முழுமையாகத் தமிழிலும்']
        : ['The same explanation in Tamil', 'அதே விளக்கம் தமிழிலும்'],
    )
  }
  perks.push([
    'This question as part of a timed mock test',
    'இந்த வினா உள்ளிட்ட நேரக் கட்டுப்பாட்டுத் தேர்வு',
  ])

  // Is there actually prose still behind the gate? If the whole explanation
  // fitted in the opening and there is no option breakdown, the decorative bars
  // would be standing in for nothing. Drop them and let the perks speak.
  const holdsProse = lede.truncated || ledeTa.truncated || wrongCount > 0

  const ask = holdsProse
    ? en(`That is the start of it. Read the rest free — it takes one account.`) +
      ta(`இது தொடக்கம் மட்டுமே. மீதியை இலவசமாகப் படிக்க ஒரு கணக்கு போதும்.`)
    : en(`Keep going — the same account turns these papers into timed mock tests.`) +
      ta(`இதே கணக்கில் இந்தத் தாள்களை நேரக் கட்டுப்பாட்டுத் தேர்வாக எழுதலாம்.`)

  return `<section class="exp" id="exp-locked" data-qid="${esc(String(q.id))}"
 data-h="Explanation" data-h-ta="விளக்கம்"
 data-wh="Why the other options are wrong" data-wh-ta="மற்ற விடைகள் ஏன் தவறு"
 data-vid="Watch the video explanation" data-vid-ta="வீடியோ விளக்கம்">
${ledeHtml}
${holdsProse ? '<div class="blurred" aria-hidden="true"><span></span><span></span><span></span><span></span></div>' : ''}
<div class="unlock">
<p class="ask">${ask}</p>
<ul>
${perks.map((p) => `<li>${en(p[0])}${ta(p[1])}</li>`).join('')}
</ul>
<a class="btn btn-brand btn-lg" href="${esc(APP_REGISTER)}">${one(
    'Create a free account',
    'இலவசக் கணக்கு தொடங்குங்க',
  )}</a>
<p class="alt">${en(
    `Already have an account? <a href="${esc(APP_LOGIN)}">Log in</a> — explanations are free on every question here.`,
  )}${ta(
    `ஏற்கனவே கணக்கு உள்ளதா? <a href="${esc(APP_LOGIN)}">உள்நுழையுங்க</a> — இங்குள்ள எல்லா வினாக்களுக்கும் விளக்கம் இலவசம்.`,
  )}</p>
</div>
</section>`
}

function tagList(q) {
  const tags = []
  if (q.subject) tags.push(q.subject)
  if (q.topic) tags.push(q.topic)
  if (q.aptitude_topic) tags.push(q.aptitude_topic)
  if (q.year) tags.push(`TNPSC ${q.year}`)
  if (q.difficulty) tags.push(`${q.difficulty} difficulty`)
  if (!tags.length) return ''
  return `<ul class="tags">${tags.map((t) => `<li>${esc(plain(t))}</li>`).join('')}</ul>`
}

/**
 * schema.org for one question. `Question` with an `acceptedAnswer` and the
 * distractors as `suggestedAnswer` is the shape Google documents for quiz
 * content, and it is what makes a result show the answer under the title.
 */
export function questionJsonLd(q, url, { level = 'TNPSC Group 1 Preliminary 2026', about } = {}) {
  const letters = optionsOf(q)
  const correct = String(q.correct_answer ?? '').trim().toUpperCase()
  const body = plain(q.question_text)
  const answerText = plain(q[`option_${correct.toLowerCase()}`] ?? '')
  const answerTextTa = plain(q[`option_${correct.toLowerCase()}_ta`] ?? '')

  const suggested = letters
    .filter((L) => L !== correct)
    .map((L) => ({ '@type': 'Answer', text: plain(q[`option_${L.toLowerCase()}`] ?? '') }))
    .filter((a) => a.text)

  const bodyTa = plain(q.question_text_ta ?? '')

  /**
   * Language-tagged values, so the Tamil wording is in the structured data and
   * not only in the body text.
   *
   * A student who meets this question on paper meets it in Tamil as often as in
   * English, and a Google Lens scan of a Tamil paper becomes a search for the
   * Tamil wording. The <title> can only be one language without becoming too
   * long to show, so it stays English; this is where the other half goes.
   */
  const langValues = (e, t) =>
    t ? [{ '@value': e, '@language': 'en' }, { '@value': t, '@language': 'ta' }] : e

  const question = {
    '@type': 'Question',
    '@id': url + '#question',
    name: langValues(plain(body, 110), bodyTa ? plain(bodyTa, 110) : null),
    text: langValues(body, bodyTa || null),
    ...(bodyTa ? { alternateName: bodyTa } : {}),
    inLanguage: bodyTa ? ['en', 'ta'] : 'en',
    answerCount: 1,
    acceptedAnswer: {
      '@type': 'Answer',
      text: langValues(
        answerText ? `${correct}. ${answerText}` : correct,
        answerTextTa ? `${correct}. ${answerTextTa}` : null,
      ),
      // `comment` carries the OPENING of the explanation and nothing more —
      // exactly the words printed above the gate (see `excerpt`). Structured
      // data must describe what the page actually shows, so the rest of the
      // explanation, which a logged-out visitor cannot read, stays out of it.
      // Tagged by the script it is actually written in, for the reason in
      // `isTamil`: 802 rows carry Tamil prose in the English column.
      ...(() => {
        const lede = excerpt(q.explanation)
        if (!lede.text) return {}
        return {
          comment: {
            '@type': 'Comment',
            text: isTamil(lede.text)
              ? { '@value': lede.text, '@language': 'ta' }
              : lede.text,
          },
        }
      })(),
    },
    ...(suggested.length ? { suggestedAnswer: suggested } : {}),
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'Quiz',
    '@id': url + '#quiz',
    url,
    name: plain(body, 110),
    educationalLevel: level,
    about: { '@type': 'Thing', name: plain(about ?? q.subject ?? 'TNPSC General Studies') },
    publisher: { '@type': 'Organization', name: BRAND, url: ORIGIN },
    hasPart: question,
  }
}

/**
 * A plain-language FAQ plus its FAQPage markup, which can win a result of its
 * own. Answers are deliberately short: the person reading them has just landed
 * from a search and wants to know whether this page is worth their time.
 */
export function faqSection(items) {
  return {
    html: `<section class="faq" id="faq">
<div class="shell">
<h2>${both('Common questions', 'அடிக்கடி கேட்கப்படும் கேள்விகள்')}</h2>
${items
      .map(
        (f) => `<details>
<summary><h3>${en(esc(f.q))}${ta(esc(f.qTa))}</h3></summary>
<div>${en(f.a)}${ta(f.aTa)}</div>
</details>`,
      )
      .join('')}
</div>
</section>`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: items.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: plain(f.a.replace(/<[^>]+>/g, ' ')) },
      })),
    },
  }
}

/** The signup pitch that closes a listing page. */
export function promo({
  heading = 'Practise these as timed tests, free',
  headingTa = 'இவற்றை நேரக் கட்டுப்பாட்டுத் தேர்வாக எழுதுங்க, இலவசம்',
  text = 'The answers and explanations here are free to read. A free account turns these papers into timed mock tests in the exam pattern, and tracks your score and weak topics. No card needed.',
  textTa = 'இங்குள்ள விடைகளும் விளக்கங்களும் இலவசம். இலவசக் கணக்கில் இந்த வினாத்தாள்களைத் தேர்வு முறைப்படி நேரக் கட்டுப்பாட்டுத் தேர்வாக எழுதலாம்; உங்கள் மதிப்பெண்ணும் பலவீனமான பகுதிகளும் கண்காணிக்கப்படும். Card தேவையில்லை.',
  cta = 'Create a free account',
  ctaTa = 'இலவசக் கணக்கு தொடங்குங்க',
  href = APP_REGISTER,
} = {}) {
  return `<section class="promo">
<h2>${both(heading, headingTa)}</h2>
<p>${both(text, textTa)}</p>
<a class="btn btn-lg" href="${esc(href)}">${one(cta, ctaTa)} →</a>
</section>`
}

/**
 * A numbered pager that stays short on a 400-page topic.
 *
 * The neighbours-and-ends set this used to use — 1, 2, n-1, n, and the three
 * around the current page — is the conventional shape and it buries the middle.
 * On the Tamil listing, 56 pages long, page 28 was reachable only by clicking
 * "next" 27 times. Google records a URL it has found but not yet fetched as
 * "Discovered – currently not indexed", and thousands of this archive's
 * question pages sat there: they are linked only from a listing page that is
 * itself twenty-odd hops from anything.
 *
 * So the step set grows by powers of two as it goes out — ±1, ±2, ±4, ±8 … —
 * which puts every page within about log2(n) clicks of every other. 56 pages
 * becomes six hops rather than twenty-seven, no page in the archive is more
 * than a few links from the hub, and a reader skimming a long listing gets a
 * way to jump that the old pager did not give them either.
 */
export function pager(pageNo, pages, hrefFor) {
  if (pages <= 1) return ''
  const want = new Set([1, 2, pages - 1, pages, pageNo - 1, pageNo, pageNo + 1])
  for (let step = 2; step < pages; step *= 2) {
    want.add(pageNo - step)
    want.add(pageNo + step)
  }
  const shown = [...want].filter((x) => x >= 1 && x <= pages).sort((a, b) => a - b)
  const out = []
  let last = 0
  for (const x of shown) {
    if (x - last > 1) out.push('<li class="gap" aria-hidden="true">…</li>')
    out.push(
      x === pageNo
        ? `<li><span class="cur" aria-current="page">${x}</span></li>`
        : `<li><a href="${esc(hrefFor(x))}">${x}</a></li>`,
    )
    last = x
  }
  return `<nav aria-label="Pages"><ol class="pager">${out.join('')}</ol></nav>`
}

export function n(x) {
  return Number(x).toLocaleString('en-IN')
}

// ─── Keyword search (build-docs/features/question-search.md) ────────────────

/** The search box. A plain GET form, so it works without JavaScript. */
export function searchForm({ autofocus = false } = {}) {
  return `<form class="qs-form" role="search" action="${BASE}/search/" method="get">
<label class="vh" for="qs-q">Search questions</label>
<input id="qs-q" name="q" type="search" maxlength="200" autocomplete="off" enterkeyhint="search"${autofocus ? ' autofocus' : ''}
 placeholder="Keyword, e.g. Vaikom, Article 356, வைக்கம்">
<button class="btn btn-brand" type="submit">${one('Search', 'தேடு')}</button>
</form>
<p class="qs-hint">${both(
    'Searches every question and its options. Add a year or an exam to narrow it: "Vaikom 2019", "Group 4 Thirukkural".',
    'ஒவ்வொரு வினாவிலும் அதன் விடைத் தேர்வுகளிலும் தேடும். ஆண்டு அல்லது தேர்வைச் சேர்க்கலாம்: "வைக்கம் 2019", "Group 4 திருக்குறள்".',
  )}</p>`
}

export const SEARCH_MAX_SHOWN = 200

// Runs in the browser (embedded via toString). Data text only reaches the
// markup through esc(), so a stem or the query can never inject HTML.
function searchClient(INDEX_URL, MAX_SHOWN, norm, parseQuery, runSearch) {
  var input = document.getElementById('qs-q')
  var status = document.getElementById('qs-status')
  var out = document.getElementById('qs-out')
  var raw = new URLSearchParams(location.search).get('q') || ''
  input.value = raw
  var EX = { 1: ['Group 1', 'குரூப் 1'], 2: ['Group 2 / 2A', 'குரூப் 2 / 2A'], 4: ['Group 4 / VAO', 'குரூப் 4 / VAO'] }
  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    })
  }
  function one(e, t) {
    return '<span class="one"><span class="l-en">' + e + '</span><span class="l-ta tamil" lang="ta">' + t + '</span></span>'
  }
  function cut(t) {
    return t.length > 280 ? t.slice(0, 279).replace(/\s+\S*$/, '') + '…' : t
  }
  // Highlights query words; each piece is escaped on its own.
  function hl(t, words) {
    var low = norm(t)
    if (!words.length || low.length !== t.length) return esc(t)
    var marks = []
    words.forEach(function (w) {
      for (var k = low.indexOf(w); k >= 0; k = low.indexOf(w, k + w.length)) marks.push([k, k + w.length])
    })
    marks.sort(function (a, b) { return a[0] - b[0] })
    var html = ''
    var at = 0
    marks.forEach(function (m) {
      if (m[0] < at) return
      html += esc(t.slice(at, m[0])) + '<mark>' + esc(t.slice(m[0], m[1])) + '</mark>'
      at = m[1]
    })
    return html + esc(t.slice(at))
  }
  // A question with no Tamil shows its English in Tamil mode too, never a blank.
  function pair(enT, taT, words) {
    if (!taT || !enT) return hl(cut(enT || taT), words)
    return '<span class="l-en">' + hl(cut(enT), words) + '</span><span class="l-ta tamil" lang="ta">' + hl(cut(taT), words) + '</span>'
  }
  if (!raw.trim()) return
  status.textContent = 'Searching…'
  fetch(INDEX_URL)
    .then(function (r) {
      if (!r.ok) throw new Error(r.status)
      return r.json()
    })
    .then(function (d) {
      var q = parseQuery(raw, d.years)
      var shown = esc(raw.trim())
      if (!q.words.length && !q.exam && !q.year) {
        status.innerHTML = one('Type at least two letters.', 'குறைந்தது இரண்டு எழுத்துகள் தட்டச்சு செய்யுங்க.')
        return
      }
      var res = runSearch(d.q, q)
      if (!res.total) {
        status.innerHTML = one('No questions found for “' + shown + '”. Try fewer or shorter words.',
          '“' + shown + '” க்கு வினாக்கள் இல்லை. குறைவான அல்லது சிறிய சொற்களை முயலுங்க.')
        return
      }
      var years = Object.keys(res.counts).map(Number).sort(function (a, b) { return b - a })
      status.innerHTML = one(res.total + ' question' + (res.total === 1 ? '' : 's') + ' for “' + shown + '” in ' +
        years.length + ' year' + (years.length === 1 ? '' : 's'),
        '“' + shown + '”: ' + years.length + ' ஆண்டுகளில் ' + res.total + ' வினாக்கள்')
      var html = '<ul class="qs-years" aria-label="Questions per year">' + years.map(function (y) {
        return '<li><a href="#y' + y + '">' + y + ' · ' + res.counts[y] + '</a></li>'
      }).join('') + '</ul>'
      var year = 0
      res.hits.slice(0, MAX_SHOWN).forEach(function (h) {
        var e = h.e
        if (e[2] !== year) {
          html += (year ? '</ul>' : '') + '<h2 class="qs-y" id="y' + e[2] + '">' + e[2] +
            ' <small>(' + res.counts[e[2]] + ')</small></h2><ul class="qs-list">'
          year = e[2]
        }
        var a = e[7]
        var ans = a >= 0 ? pair(e[5][a] || '', e[6][a] || '', q.words) : ''
        html += '<li><a class="st" href="' + esc(e[0]) + '">' + pair(e[3], e[4], q.words) + '</a>' +
          '<span class="meta">' + one('TNPSC ' + EX[e[1]][0] + ' · ' + e[2], 'TNPSC ' + EX[e[1]][1] + ' · ' + e[2]) + '</span>' +
          (ans ? '<span class="ans"><b>' + one('Answer', 'விடை') + ' (' + 'ABCDE'[a] + '):</b> ' + ans + '</span>' : '') +
          '</li>'
      })
      html += '</ul>'
      if (res.total > MAX_SHOWN) {
        html += '<p class="qs-hint">' + one('Showing the first ' + MAX_SHOWN + ' of ' + res.total +
          '. Add a word, a year or an exam to narrow it.',
          res.total + ' இல் முதல் ' + MAX_SHOWN + ' காட்டப்படுகின்றன. ஒரு சொல், ஆண்டு அல்லது தேர்வைச் சேர்த்துச் சுருக்குங்க.') + '</p>'
      }
      out.innerHTML = html
    })
    .catch(function () {
      status.innerHTML = one('Could not load the search. Check your connection and ', 'தேடலை ஏற்ற முடியவில்லை. இணைப்பைச் சரிபார்த்து ') +
        '<a href="">' + one('try again', 'மீண்டும் முயலுங்க') + '</a>.'
    })
}

export const SEARCH_SCRIPT = `<script>(function(){
${norm.toString()}
${parseQuery.toString()}
${runSearch.toString()}
(${searchClient.toString()})(${JSON.stringify(`${BASE}/search-index.json`)}, ${SEARCH_MAX_SHOWN}, norm, parseQuery, runSearch);
})();</script>`
