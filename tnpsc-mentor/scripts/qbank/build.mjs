// ─── Build the public question archive ───────────────────────────────────────
//   node scripts/qbank/build.mjs             (reads server/_qbank/questions.ndjson)
//   node scripts/qbank/build.mjs --limit 500 (a quick sample to eyeball)
//   node scripts/qbank/build.mjs --out some/dir
//
// Output is a self-contained static tree in qbank-dist/ — nothing in it needs a
// server beyond nginx, and nothing in it needs JavaScript to be readable. See
// scripts/qbank/README.md for how it is served.
//
// Scope: previous-year TNPSC papers only — categories pyq, pyq2 and pyq4.
// Those questions are TNPSC's own published material, so the question and its
// correct answer go out in full. The EXPLANATION does not: it is gated behind a
// free sign-in, which is the whole point — the question earns the search result,
// the explanation earns the account. See lockedExplanation() in render.mjs for
// why the text is withheld rather than merely blurred.
//
// Shape. Papers lead on the hub, because 'tnpsc group 2 2024 question paper' is
// a search people make; the 2026 prelims units are the second axis, so the
// archive and the answer-key pages speak one vocabulary.
//
//   /questions/                             the archive hub, the 8 prelims units
//   /questions/<unit>/                      a unit, its topics, paginated
//   /questions/<unit>/<topic>/              a topic, paginated
//   /questions/past-papers/<group>-<year>/  one past paper, paginated
//   /questions/q/<slug>/                    ONE question — the page meant to win
//                                           an exact-match search for its wording
//
// Only the question pages carry content; the rest exist to get a crawler to
// them and to give a visitor somewhere to go next.

import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { UNIT_OTHER, ALL_UNITS, resolveUnit, slugify } from './taxonomy.mjs'
import { findRepeats } from './repeats.mjs'
import { guestCta, guestRunnerPage, GUEST_CSS, GUEST_PATH } from './guest.mjs'
import { findSimilar, conceptReport } from './similar.mjs'
import {
  CSS, ORIGIN, BASE, HUB_PATH, BRAND,
  esc, plain, excerpt, page, questionJsonLd, promo, pager, mathText, hasMath, n,
  setFooterUnits, faqSection, en, ta, both, one,
  questionCard, answerSection, explanationSection, questionFaq, miniQuestion,
  repeatNotice, toc,
  APP_REGISTER,
  APP_ENTRY,
  CA_STRIP_SSI,
  searchForm,
  SEARCH_SCRIPT,
  CA_PATH, TELEGRAM_URL, YOUTUBE_URL, PLAY_STORE_URL, examUpdates,
} from './render.mjs'
import { indexEntry, EXAMS } from './search.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../..')
const argv = process.argv.slice(2)
const argOf = (flag, dflt) => {
  const i = argv.indexOf(flag)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt
}
const OUT = resolve(ROOT, argOf('--out', 'qbank-dist'))
const LIMIT = Number(argOf('--limit', 0)) || 0
const SRC = resolve(ROOT, argOf('--src', 'server/_qbank/questions.ndjson'))

/**
 * Questions per listing page.
 *
 * A listing used to be one line per question; it now carries each question in
 * full — stem, options and the marked answer — because a page titled "TNPSC
 * Group 1 2026 Question Paper with Answers" should BE that, not an index of
 * links to it. Twenty-five whole questions is about 60 kB; fifty was too much
 * to scroll and too much to download on a phone.
 */
const PER_PAGE = 25
/** Sitemaps cap at 50,000 URLs; stay under it. */
const PER_SITEMAP = 45000
/**
 * Fewest questions a topic needs before it gets a page of its own.
 *
 * `topic` in the bank is very fine-grained — the previous-year banks produce
 * well over a thousand distinct values for five thousand questions, many of
 * them used once. A listing page holding one question is nearly all header,
 * footer and promo: thin content, which Google is right to think little of,
 * and it spends crawl budget that belongs to the question pages.
 *
 * So a small topic keeps grouping the questions (it still decides which
 * siblings a question page links to, and it still shows in the tag list) but
 * gets no URL. Those questions are reachable from their unit page, which lists
 * every question in the unit.
 */
const MIN_TOPIC = 5

/**
 * Largest share of its unit a topic may hold and still get a page.
 *
 * The Group 2 and Group 4 banks file their general-studies rows with the real
 * subject in `topic`, which is how resolveUnit() places them. That leaves a
 * topic called 'Polity' holding 59% of Indian Polity, and one called
 * 'Geography' holding 67% of Geography of India — a page that is a synonym for
 * its own unit and lists most of the same questions. Two near-identical pages
 * compete with each other for the same search and neither wins.
 *
 * A topic that is half its unit is not a subdivision of it. Real subdivisions
 * sit far below this line: Biology is 32% of General Science, Tamil Literature
 * 26% of Tamil, the biggest aptitude topic 6% of Aptitude.
 */
const MAX_TOPIC_SHARE = 0.5

// ─── Load ────────────────────────────────────────────────────────────────────

if (!existsSync(SRC)) {
  console.error(`No export found at ${SRC}
Run the export first:
  STUDIO_USER=tnpscadmin STUDIO_PASSWORD=… node scripts/qbank/export.mjs`)
  process.exit(1)
}

console.log(`Reading ${SRC}…`)
let rows = readFileSync(SRC, 'utf8')
  .split('\n')
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l))
if (LIMIT) rows = rows.slice(0, LIMIT)
console.log(`  ${n(rows.length)} rows`)

// ─── Scope guard ─────────────────────────────────────────────────────────────
// export.mjs already selects only these three categories. This repeats the test
// because the NDJSON on disk can outlive a scope decision, and a stale export
// must not quietly put the paid banks on the open web. Two cheap independent
// checks beat one leak.

const ALLOWED_CATEGORIES = new Set(['pyq', 'pyq2', 'pyq4'])
const outOfScope = rows.filter((q) => !ALLOWED_CATEGORIES.has(q.category))
if (outOfScope.length) {
  const byCat = new Map()
  for (const q of outOfScope) byCat.set(String(q.category), (byCat.get(String(q.category)) ?? 0) + 1)
  console.log(`  dropped ${n(outOfScope.length)} row(s) outside the published scope:`)
  for (const [c, k] of [...byCat].sort((a, b) => b[1] - a[1])) console.log(`    ${c.padEnd(18)} ${n(k)}`)
  rows = rows.filter((q) => ALLOWED_CATEGORIES.has(q.category))
}

// ─── Bring the figures into the archive ──────────────────────────────────────
// Question figures were linked straight at db.tnpscmentors.in, the self-hosted
// Supabase host. That host exists to be locked down: conf.d/tnpsc-bot-block.conf
// 403s every indexing bot so Studio can never be crawled, and the 403 catches
// /robots.txt with everything else. Google's rule for a robots.txt that answers
// 403 is that the whole host is off-limits — so every figure on an archive page
// meant to rank was, from Googlebot's side, an image it was forbidden to fetch.
//
// Rather than punch a crawler-shaped hole in the database host's front door,
// the figures move here. There are only a few dozen, they are already public,
// and an archive that serves its own images is the same archive the rest of
// this build already produces — self-contained, same-origin, one less host in
// the critical path for a page that has to render for a crawler.
//
// Rewrites happen before anything renders, so the rest of the build never sees
// a remote URL. The files themselves are fetched further down, once the set of
// questions that actually ship is known.

const REMOTE_IMG = /^https?:\/\/db\.tnpscmentors\.in\/storage\/v1\/object\/public\/(.+)$/
const IMG_DIR = 'img'
/** remote URL → path inside the archive, for every figure that survives. */
const imageJobs = new Map()

function localiseImage(src) {
  if (typeof src !== 'string') return src
  const m = src.match(REMOTE_IMG)
  if (!m) return src
  // Keep the bucket's own path: it is already unique, already tidy, and makes
  // a stray 404 traceable back to the object it came from.
  const rel = `${IMG_DIR}/${m[1].replace(/[^A-Za-z0-9._/-]/g, '_')}`
  imageJobs.set(src, rel)
  return `${BASE}/${rel}`
}

for (const q of rows) {
  if (Array.isArray(q.images)) q.images = q.images.map(localiseImage)
  if (q.option_images && typeof q.option_images === 'object') {
    for (const k of Object.keys(q.option_images)) {
      q.option_images[k] = localiseImage(q.option_images[k])
    }
  }
}
if (imageJobs.size) console.log(`  ${n(imageJobs.size)} figure(s) will be served from the archive`)

// ─── Reject what should not be published ─────────────────────────────────────
// A question with no answer, a missing option or two identical options is a
// data bug, and one of those on the open web is worse than a gap in the archive.
// (The duplicate-option fault is real and known — supabase notes on the pyq2
// Tamil bank.) These are reported, not silently dropped.

const LETTERS = ['A', 'B', 'C', 'D', 'E']
const rejected = []
const blemished = []

/** The option letters a row has, lower-cased and flattened for comparison. */
function optionMap(q) {
  const opts = {}
  for (const L of LETTERS) {
    const v = q[`option_${L.toLowerCase()}`]
    if (v != null && String(v).trim() !== '') opts[L] = plain(v).toLowerCase()
  }
  return opts
}

/** Finds the first pair of identical options, or null. */
function duplicatePair(opts) {
  const seen = new Map()
  for (const [L, v] of Object.entries(opts)) {
    if (seen.has(v)) return { first: seen.get(v), second: L, text: v }
    seen.set(v, L)
  }
  return null
}

/** A fault that makes the question unpublishable. */
function defect(q) {
  const text = String(q.question_text ?? '').trim()
  // Not a character count. 'Galena is' is a complete cloze-style question at
  // nine characters, and the bank has a number like it; counting characters
  // threw them away. What separates a terse stem from a truncated one is
  // whether it is a phrase at all.
  if (text.length < 8 || text.split(/\s+/).filter(Boolean).length < 2) {
    return 'stem missing or truncated'
  }

  const correct = String(q.correct_answer ?? '').trim().toUpperCase()
  if (!LETTERS.includes(correct)) return `correct_answer is ${JSON.stringify(q.correct_answer)}`

  const opts = optionMap(q)
  if (Object.keys(opts).length < 2) return 'fewer than two options'
  if (!opts[correct]) return `correct_answer ${correct} has no option`

  // Two identical options are a transcription fault, and TNPSC's own printed
  // papers carry a few of them. That only makes a question unanswerable when
  // the keyed answer is one of the pair — then two options are both right and
  // nobody can be told which to pick. A duplicate between two distractors
  // leaves the answer unambiguous, so the question still goes out; it is
  // recorded as a blemish instead.
  const dup = duplicatePair(opts)
  if (dup && (dup.first === correct || dup.second === correct)) {
    return `options ${dup.first} and ${dup.second} are identical and ${correct} is the keyed answer ` +
      `("${plain(dup.text, 40)}")`
  }
  return null
}

const clean = []
for (const q of rows) {
  const why = defect(q)
  if (why) {
    rejected.push({ id: q.id, external_id: q.external_id, category: q.category, why })
    continue
  }
  clean.push(q)
  const dup = duplicatePair(optionMap(q))
  if (dup) {
    blemished.push({
      id: q.id,
      external_id: q.external_id,
      category: q.category,
      why: `options ${dup.first} and ${dup.second} are identical ("${plain(dup.text, 40)}") — ` +
        `both distractors, so the answer is still unambiguous`,
    })
  }
}
console.log(`  ${n(clean.length)} publishable, ${n(rejected.length)} held back as unanswerable`)
if (blemished.length) console.log(`  ${n(blemished.length)} published with a duplicated distractor`)

// Stable order so a rebuild assigns the same slug to the same question and no
// URL ever moves.
clean.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

// ─── Slugs ───────────────────────────────────────────────────────────────────
// Keyword-first, from the question's own wording — that is the string people
// search. A Tamil-only stem slugifies to '' (no transliteration), so those fall
// back to the row id.

const takenSlugs = new Set()
for (const q of clean) {
  let base = slugify(plain(q.question_text), 80)
  if (!base) base = `tnpsc-question-${String(q.id).slice(0, 8)}`
  let slug = base
  let i = 2
  while (takenSlugs.has(slug)) slug = `${base}-${i++}`
  takenSlugs.add(slug)
  q._slug = slug
  q._path = `${BASE}/q/${slug}/`
}

// ─── Group into units and topics ─────────────────────────────────────────────

function topicOf(q) {
  return (
    plain(q.topic) ||
    plain(q.aptitude_topic) ||
    plain(q.ca_topic) ||
    plain(q.subject) ||
    'General'
  )
}

const units = new Map() // unitKey -> { def, questions, topics: Map<name,{slug,questions}> }
for (const def of ALL_UNITS) {
  units.set(def.key, { def, questions: [], topics: new Map() })
}

for (const q of clean) {
  const def = resolveUnit(q)
  const u = units.get(def.key)
  q._unit = def
  u.questions.push(q)

  const name = topicOf(q)
  let t = u.topics.get(name)
  if (!t) {
    // Topic slugs are unique within their unit only, which is all the URL needs.
    let base = slugify(name, 60) || 'general'
    let slug = base
    let i = 2
    const used = new Set([...u.topics.values()].map((x) => x.slug))
    while (used.has(slug)) slug = `${base}-${i++}`
    t = { name, slug, questions: [] }
    u.topics.set(name, t)
  }
  t.questions.push(q)
  q._topic = t
}

// Drop units with nothing in them, and order topics biggest-first.
const liveUnits = ALL_UNITS.map((d) => units.get(d.key)).filter((u) => u.questions.length > 0)
let smallTopics = 0
let orphanQuestions = 0
for (const u of liveUnits) {
  u.path = `${BASE}/${u.def.key}/`
  const all = [...u.topics.values()].sort((a, b) => b.questions.length - a.questions.length)

  const worthAPage = (t) =>
    t.questions.length >= MIN_TOPIC && t.questions.length < u.questions.length * MAX_TOPIC_SHARE

  u.topicList = all.filter(worthAPage)
  for (const t of u.topicList) t.path = `${u.path}${t.slug}/`

  // The rest keep their grouping but lose their URL, so a question in one links
  // its topic's siblings and then points at the unit rather than a dead path.
  const small = all.filter((t) => !worthAPage(t))
  smallTopics += small.length
  for (const t of small) {
    t.path = u.path
    t.listed = false
    orphanQuestions += t.questions.length
  }

  // Sibling sets, in the order the question pages walk them: every topic that
  // has a page, then everything else in the unit as one pool.
  u.groups = [
    ...u.topicList.map((t) => ({ topic: t, questions: t.questions })),
    ...(small.length ? [{ topic: null, questions: small.flatMap((t) => t.questions) }] : []),
  ]
}
console.log(
  `  ${n(liveUnits.reduce((a, u) => a + u.topicList.length, 0))} topics get a page; ` +
    `${n(smallTopics)} others (${n(orphanQuestions)} questions) stay on their unit page`,
)

// ─── Past papers, by group and year ──────────────────────────────────────────
// 'tnpsc group 1 2019 question paper with answers' is a search people actually
// make, so each past paper gets its own listing.

const GROUP_LABELS = {
  pyq: { label: 'Group 1', labelTa: 'குரூப் 1', slug: 'group-1' },
  pyq2: { label: 'Group 2 / 2A', labelTa: 'குரூப் 2 / 2A', slug: 'group-2' },
  pyq4: { label: 'Group 4 / VAO', labelTa: 'குரூப் 4 / VAO', slug: 'group-4' },
}

/**
 * The answer-key pages that are already live (src/App.tsx). A paper page here
 * and its answer-key page there both answer 'tnpsc group 1 2024 answer key', so
 * they are linked rather than left to split the same query between them: this
 * page is the paper question by question, that one is the key and the PDF.
 */
const ANSWER_KEY_PAGES = {
  'group-1-2025': '/tnpsc-group-1-answer-key-2025',
  'group-1-2024': '/tnpsc-group-1-answer-key-2024',
  'group-1-2022': '/tnpsc-group-1-answer-key-2022',
  'group-2-2025': '/tnpsc-group-2-answer-key-2025',
  'group-2-2024': '/tnpsc-group-2-answer-key-2024',
  'group-4-2025': '/tnpsc-group-4-answer-key-2025',
  'group-4-2024': '/tnpsc-group-4-answer-key-2024',
}

/**
 * The paper's own question number, recovered from external_id (`…_Q37`).
 *
 * Only about a fifth of the bank carries it: all of Group 1 2026, most of the
 * other Group 1 papers, none of Group 2 or Group 4. So it is used strictly
 * all-or-nothing per paper — a paper whose every question has a number is shown
 * in the paper's own order WITH those numbers, and any other paper is shown in
 * its stable id order with no numbers at all. Numbering questions 1..200 in an
 * order we cannot vouch for would be a plain lie on a page that calls itself a
 * question paper.
 */
function paperQno(q) {
  const m = String(q.external_id ?? '').match(/_Q(\d+)$/)
  return m ? Number(m[1]) : null
}

const papers = new Map() // slug -> { label, year, slug, questions }
for (const q of clean) {
  const g = GROUP_LABELS[q.category]
  if (!g || !q.year) continue
  const slug = `${g.slug}-${q.year}`
  let p = papers.get(slug)
  if (!p) {
    p = {
      slug,
      label: g.label,
      labelTa: g.labelTa,
      year: Number(q.year),
      questions: [],
      path: `${BASE}/past-papers/${slug}/`,
    }
    papers.set(slug, p)
  }
  p.questions.push(q)
  q._paper = p
}
for (const p of papers.values()) {
  p.numbered = p.questions.every((q) => paperQno(q) !== null)
  if (p.numbered) p.questions.sort((a, b) => paperQno(a) - paperQno(b))
}
// Questions that genuinely come round again. Rare by design — see repeats.mjs.
const repeats = findRepeats(clean)
const repeatGroups = new Set(
  [...repeats.values()].map((g) => g.map((q) => q.id).sort().join('|')),
)
console.log(
  `  ${n(repeatGroups.size)} question(s) asked in more than one paper ` +
    `(${n(repeats.size)} pages carry a repeat notice)`,
)

const paperList = [...papers.values()].sort((a, b) => b.year - a.year || a.label.localeCompare(b.label))
console.log(
  `  ${paperList.filter((p) => p.numbered).length} of ${paperList.length} papers keep their own question numbers`,
)

// What else TNPSC has asked about the same thing. Near-duplicates are excluded:
// they already have a repeat notice of their own, and offering the same question
// back as "similar" teaches nobody anything.
const similar = findSimilar(clean, { perQuestion: 3, exclude: repeats })
const byId = new Map(clean.map((q) => [q.id, q]))
let crossPaper = 0
for (const [id, list] of similar) {
  const mine = byId.get(id)?._paper?.slug
  if (list.some((o) => o._paper?.slug !== mine)) crossPaper++
}
console.log(
  `  ${n(similar.size)} of ${n(clean.length)} questions have subject-matter matches ` +
    `(${n(crossPaper)} reach another paper)`,
)
const concepts = conceptReport(clean)
console.log(
  `  ${concepts.length} concept families tag the bank: ` +
    concepts.slice(0, 6).map((c) => `${c.name} ${c.questions}`).join(', ') +
    `, … smallest ${concepts.at(-1).name} ${concepts.at(-1).questions}`,
)

// ─── Writing ─────────────────────────────────────────────────────────────────

let filesWritten = 0
function write(relPath, body) {
  const full = join(OUT, relPath)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, body)
  filesWritten++
}

/** A page at a path like '/questions/foo/' lands at 'foo/index.html'; the hub
 * at '/' lands on 'index.html', which is what nginx serves for the root. */
function writePage(path, html) {
  const rel = path.replace(new RegExp(`^${BASE}/?`), '').replace(/\/$/, '')
  write(rel ? join(rel, 'index.html') : 'index.html', html)
}

// Every page carries the footer, so it must only name units that exist in this
// build — with the scope narrowed to past papers, several of the eight units can
// come out empty.
setFooterUnits(liveUnits.map((u) => u.def).filter((d) => d.key !== UNIT_OTHER.key))

console.log(`\nWriting to ${OUT}`)
rmSync(OUT, { recursive: true, force: true })
write('archive.css', CSS + GUEST_CSS)
// Self-hosted KaTeX for the guest test runner: the CSP allows scripts from 'self' only.
for (const f of ['katex.min.js', 'katex.min.css', 'contrib/auto-render.min.js']) {
  write(`katex/${f.replace('contrib/', '')}`, readFileSync(resolve(ROOT, 'node_modules/katex/dist', f)))
}
for (const f of readdirSync(resolve(ROOT, 'node_modules/katex/dist/fonts')).filter((x) => x.endsWith('.woff2'))) {
  write(`katex/fonts/${f}`, readFileSync(resolve(ROOT, 'node_modules/katex/dist/fonts', f)))
}
for (const f of [
  'logo-mark.png',
  'social.png',
]) {
  write(f, readFileSync(resolve(ROOT, 'scripts/qbank/assets', f)))
}

// The figures, fetched from the object store and written into the tree. See the
// note by `localiseImage`. A cache under scripts/qbank/assets/figures keeps a
// rebuild offline-capable and stops a few dozen requests going out every time.
//
// A figure that cannot be fetched is a HARD failure, not a warning: the markup
// has already been rewritten to point at a local path, so letting the build
// finish would ship a page with a broken image and no way back to the original.
const FIG_CACHE = resolve(ROOT, 'scripts/qbank/assets/figures')
if (imageJobs.size) {
  console.log(`Fetching ${n(imageJobs.size)} figure(s)…`)
  let fetched = 0
  let cached = 0
  const missing = []
  for (const [url, rel] of imageJobs) {
    const cachePath = join(FIG_CACHE, rel.slice(IMG_DIR.length + 1))
    let body = null
    if (existsSync(cachePath)) {
      body = readFileSync(cachePath)
      cached++
    } else {
      try {
        const res = await fetch(url)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        body = Buffer.from(await res.arrayBuffer())
        mkdirSync(dirname(cachePath), { recursive: true })
        writeFileSync(cachePath, body)
        fetched++
      } catch (err) {
        missing.push(`${url} — ${err.message}`)
        continue
      }
    }
    write(rel, body)
  }
  if (missing.length) {
    console.error(`\n${missing.length} figure(s) could not be fetched:`)
    for (const m of missing) console.error(`  ${m}`)
    console.error('\nThe pages that use them would ship with a broken image. Fix the')
    console.error('source objects (or prime scripts/qbank/assets/figures/) and rebuild.')
    process.exit(1)
  }
  console.log(`  ${n(fetched)} downloaded, ${n(cached)} from cache`)
}

const HUB = { name: 'Previous year questions', path: HUB_PATH }
const PAPERS = { name: 'Past papers', path: `${BASE}/past-papers/` }
const sitemapUrls = []
const track = (path, priority, changefreq) => sitemapUrls.push({ path, priority, changefreq })

// ─── Sidebar boxes ───────────────────────────────────────────────────────────
// The answer-key pages put their switchers in a boxed sidebar rather than in a
// row of pills competing with the H1, and for the same reason: somebody who
// landed on the wrong paper or the wrong subject is then one tap from the right
// one, on every page, without having to understand the URL.

function papersBox(activeSlug) {
  return {
    title: one('Question papers', 'வினாத்தாள்கள்'),
    items: paperList.map((p) => ({
      href: p.path,
      label: `TNPSC ${esc(p.label)} ${p.year}`,
      active: p.slug === activeSlug,
    })),
  }
}

function subjectsBox(activeKey) {
  return {
    title: one('Subjects', 'பாடங்கள்'),
    items: liveUnits.map((u) => ({
      href: u.path,
      label: esc(u.def.en),
      count: n(u.questions.length),
      active: u.def.key === activeKey,
    })),
  }
}

function topicsBox(u, activeSlug) {
  if (!u.topicList.length) return { items: [] }
  return {
    title: one(`In ${u.def.en}`, 'இந்தப் பாடத்தில்'),
    items: u.topicList.map((t) => ({
      href: t.path,
      label: esc(t.name),
      count: n(t.questions.length),
      active: t.slug === activeSlug,
    })),
  }
}

// ─── The FAQ ─────────────────────────────────────────────────────────────────
// Written for somebody who has just arrived from a search and does not know us:
// whether these are the real questions, what costs money, and how to read them
// in Tamil. It carries FAQPage markup, so it goes only on the two hub pages —
// the same block repeated across five thousand pages reads as boilerplate.

const FAQ_ITEMS = [
  {
    q: 'Are these the real TNPSC questions?',
    qTa: 'இவை உண்மையான TNPSC வினாக்களா?',
    a:
      'Yes. Every question here comes from a TNPSC previous-year paper, and each one shows the exam and the ' +
      'year it was asked in. The marked answer is the keyed answer from that paper. The explanations are ' +
      'written by our team and are not official.',
    aTa:
      'ஆம். இங்குள்ள ஒவ்வொரு வினாவும் TNPSC-ன் முந்தைய ஆண்டு வினாத்தாளில் இருந்து எடுக்கப்பட்டது; எந்தத் ' +
      'தேர்வு, எந்த ஆண்டு என்பதும் ஒவ்வொன்றிலும் காட்டப்படுகிறது. குறிக்கப்பட்ட விடை அந்த வினாத்தாளின் ' +
      'அதிகாரப்பூர்வ விடை. விளக்கங்கள் எங்கள் குழு எழுதியவை — அவை அதிகாரப்பூர்வமானவை அல்ல.',
  },
  {
    q: 'Does it cost anything?',
    qTa: 'இதற்குக் கட்டணம் உண்டா?',
    a:
      'The questions, the correct answers and the explanations are free to read, with no account and no ' +
      'sign-in. A free account lets you write these papers as timed tests and tracks your progress. ' +
      'No card is needed for that.',
    aTa:
      'வினாக்கள், சரியான விடைகள், விளக்கங்கள் அனைத்தையும் கணக்கு இல்லாமல், உள்நுழையாமல் இலவசமாகப் ' +
      'படிக்கலாம். இலவசக் கணக்கு தொடங்கினால் இந்த வினாத்தாள்களை நேரக் கட்டுப்பாட்டுத் தேர்வாக எழுதலாம்; ' +
      'உங்கள் முன்னேற்றமும் கண்காணிக்கப்படும். அதற்கு Card தேவையில்லை.',
  },
  {
    q: 'How do I see why an answer is correct?',
    qTa: 'ஒரு விடை ஏன் சரி என்று எப்படிப் பார்ப்பது?',
    a:
      'Open any question. The full explanation is right under the answer, in Tamil and English, ' +
      'including why each wrong option is wrong.',
    aTa:
      'எந்த வினாவையும் திறந்தால், விடைக்குக் கீழேயே தமிழிலும் ஆங்கிலத்திலும் முழு விளக்கம் உள்ளது, ' +
      'தவறான விடைகள் ஏன் தவறு என்பதுடன்.',
  },
  {
    q: 'Can I read everything in Tamil?',
    qTa: 'எல்லாவற்றையும் தமிழில் படிக்க முடியுமா?',
    a:
      'Use the <b>Both / English / தமிழ்</b> switch at the top of any page; your choice is remembered. ' +
      'The Group 1 papers are fully bilingual. Some Group 2 and Group 4 questions exist only in English ' +
      'so far — those stay in English even on the Tamil setting.',
    aTa:
      'எந்தப் பக்கத்திலும் மேலே உள்ள <b>Both / English / தமிழ்</b> என்ற தேர்வைப் பயன்படுத்துங்க; உங்கள் ' +
      'தேர்வு நினைவில் வைக்கப்படும். குரூப் 1 வினாத்தாள்கள் முழுமையாக இருமொழியில் உள்ளன. குரூப் 2, ' +
      'குரூப் 4-ல் சில வினாக்கள் இதுவரை ஆங்கிலத்தில் மட்டுமே உள்ளன.',
  },
  {
    q: 'Which exams and years are here?',
    qTa: 'எந்தத் தேர்வுகள், எந்த ஆண்டுகள் உள்ளன?',
    a: '', // filled in below, once the papers are known
    aTa: '',
  },
]

// ─── Listing helper ──────────────────────────────────────────────────────────
// Splits a question list into pages and writes each one. Page 1 lives at the
// bare path; page 2+ at /page-2/ etc., each rel=prev/next linked so a crawler
// walks the whole set, and each canonical to itself.

function writeListing({
  path, questions, crumbs, title, description,
  h1, h1Ta, lede, ledeTa, eyebrow, eyebrowTa,
  extraBody = '', stats = [], sidebar = [], sticky, numbered = false,
  // A paper page is one paper, so stamping each of its 200 questions with the
  // same name would be noise. Every other listing mixes papers.
  showSource = true,
}) {
  const pages = Math.max(1, Math.ceil(questions.length / PER_PAGE))
  const hrefFor = (p) => (p === 1 ? path : `${path}page-${p}/`)

  for (let p = 1; p <= pages; p++) {
    const slice = questions.slice((p - 1) * PER_PAGE, p * PER_PAGE)
    const thisPath = hrefFor(p)
    const suffix = pages > 1 ? ` — page ${p} of ${pages}` : ''

    const rowsHtml = `<ul class="minis">${slice
      .map((q) => miniQuestion(q, { num: numbered ? paperQno(q) : undefined, source: showSource }))
      .join('')}</ul>`

    const statsHtml = stats.length
      ? `<ul class="stats">${stats
          .map((s) => `<li><b>${esc(s.value)}</b>${one(s.label, s.labelTa)}</li>`)
          .join('')}</ul>`
      : ''

    const body = `<section class="hero">
${eyebrow ? `<p class="eyebrow">${one(eyebrow, eyebrowTa)}</p>` : ''}
<h1>${en(esc(h1) + esc(suffix))}${h1Ta ? ta(esc(h1Ta) + esc(suffix)) : ''}</h1>
${lede ? `<p class="lede">${both(lede, ledeTa)}</p>` : ''}
${statsHtml}
</section>
${p === 1 ? extraBody : ''}
${rowsHtml}
${pager(p, pages, hrefFor)}
${promo()}`

    writePage(
      thisPath,
      page({
        title: `${title}${suffix} | ${BRAND}`,
        description: description || lede || title,
        path: thisPath,
        crumbs: [...crumbs, ...(p > 1 ? [{ name: `Page ${p}`, path: thisPath }] : [])],
        body,
        sidebar,
        sticky,
        math: slice.some((q) => hasMath(q.question_text)),
        prev: p > 1 ? hrefFor(p - 1) : undefined,
        next: p < pages ? hrefFor(p + 1) : undefined,
        // Page 2+ repeats questions that have their own pages: navigation, not a destination.
        // noindex,follow keeps the links crawlable (Search Console 2026-12-01: these sat in
        // "Crawled - currently not indexed").
        noindex: p > 1,
      }),
    )
    if (p === 1) track(thisPath, 0.6, 'weekly')
  }
  return pages
}

// ─── Papers, grouped by exam ─────────────────────────────────────────────────
// Twenty-three papers in one flat list is a wall. Grouped under the three exams,
// with the years as tiles, it is the "Choose Your Exam" shape the answer-key
// pages use — and the first question a visitor actually has is which exam they
// are sitting.

const GROUP_ORDER = ['Group 1', 'Group 2 / 2A', 'Group 4 / VAO']
const GROUP_TA = Object.fromEntries(
  Object.values(GROUP_LABELS).map((g) => [g.label, g.labelTa]),
)

function papersByGroup() {
  const byGroup = new Map()
  for (const p of paperList) {
    if (!byGroup.has(p.label)) byGroup.set(p.label, [])
    byGroup.get(p.label).push(p)
  }
  return GROUP_ORDER.filter((g) => byGroup.has(g)).map((g) => ({
    label: g,
    labelTa: GROUP_TA[g] ?? g,
    papers: byGroup.get(g),
  }))
}

function paperSections() {
  return papersByGroup()
    .map(
      (g) => `<h2 class="sec reveal" id="${g.label.replace(/^Group (\d).*/, 'group-$1')}">${both(`TNPSC ${g.label}`, `TNPSC ${g.labelTa}`)}</h2>
<p class="sub">${both(
        `${g.papers.length} papers · ${n(g.papers.reduce((a, p) => a + p.questions.length, 0))} questions`,
        `${g.papers.length} வினாத்தாள்கள் · ${n(g.papers.reduce((a, p) => a + p.questions.length, 0))} வினாக்கள்`,
      )}</p>
<ul class="grid reveal">${g.papers
        .map(
          (p) => `<li class="tile">
<a class="t" href="${esc(p.path)}">${esc(p.label)} ${p.year}</a>
<span class="meta"><b>${n(p.questions.length)}</b> ${one('questions with answers', 'வினாக்கள் + விடைகள்')}</span>
</li>`,
        )
        .join('')}</ul>`,
    )
    .join('\n')
}

// Now that the papers are known, finish the last FAQ answer.
{
  const years = paperList.map((p) => p.year)
  const span = `${Math.min(...years)} to ${Math.max(...years)}`
  const summary = papersByGroup()
    .map((g) => `${g.label} (${g.papers.map((p) => p.year).join(', ')})`)
    .join('; ')
  const last = FAQ_ITEMS[FAQ_ITEMS.length - 1]
  last.a = `${n(paperList.length)} papers from ${span}: ${summary}. That is ${n(clean.length)} questions in all. We add a paper whenever TNPSC releases one.`
  last.aTa = `${span} ஆண்டுகளுக்கிடையேயான ${n(paperList.length)} வினாத்தாள்கள் — மொத்தம் ${n(clean.length)} வினாக்கள். TNPSC புதிய வினாத்தாள் வெளியிடும்போது அதையும் சேர்ப்போம்.`
}
const FAQ = faqSection(FAQ_ITEMS)

// ─── The hub ─────────────────────────────────────────────────────────────────

const totalQ = clean.length
const unitTiles = liveUnits
  .map(
    (u) => `<li class="tile">
<a class="t" href="${esc(u.path)}">${en(esc(u.def.en))}${ta(esc(u.def.ta))}</a>
<span class="meta">${
      u.def.weight ? `<span class="chip">${u.def.weight} ${one('marks in 2026', 'மதிப்பெண் 2026')}</span>` : ''
    }<b>${n(u.questions.length)}</b> ${one('questions', 'வினாக்கள்')}</span>
</li>`,
  )
  .join('\n')

const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`
const ICON = {
  paper: svg('M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5'),
  book: svg('M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM8 7h8M8 11h6'),
  timer: svg('M12 4a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v5l3 2M9 1h6'),
  news: svg('M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5'),
}

/** One "Start practising" box: the whole card is the link. */
function homeBox(href, icon, [t, tTa], [d, dTa], [go, goTa]) {
  return `<li><a class="box" href="${esc(href)}"><span class="ico">${icon}</span>
<b>${both(t, tTa)}</b><span class="d">${both(d, dTa)}</span><span class="go">${one(go, goTa)}</span></a></li>`
}

/** Full-width hero band + stats strip, above the sidebar/content grid. */
function homeTop() {
  const gets = [
    ['Real past papers and subject-wise practice', 'உண்மையான வினாத்தாள்கள், பாட வாரியான பயிற்சி'],
    ['Full mock tests and test series', 'முழு மாதிரித் தேர்வுகள், தேர்வுத் தொடர்'],
    ['Daily current affairs, read and quiz', 'தினசரி நடப்பு நிகழ்வுகள், படிக்க + வினாடி வினா'],
    ['Every answer explained in Tamil and English', 'ஒவ்வொரு விடைக்கும் தமிழ், ஆங்கில விளக்கம்'],
  ]
  return `<section class="home-hero"><div class="shell">
<div class="hh-text">
<p class="eyebrow">Group 1 · Group 2 / 2A · Group 4 / VAO</p>
<h1>${en(`Your one-stop TNPSC preparation<span class="sub">TNPSC previous year question papers with answers, mock tests and daily current affairs</span>`)}${ta(
    `உங்கள் முழுமையான TNPSC தயாரிப்பு<span class="sub">TNPSC முந்தைய ஆண்டு வினாத்தாள்கள் விடைகளுடன், மாதிரித் தேர்வுகள், தினசரி நடப்பு நிகழ்வுகள்</span>`,
  )}</h1>
<p class="lede">${both(
    `Every question from ${n(paperList.length)} real TNPSC papers with the correct answer and a full explanation. Free to read, no sign-up needed.`,
    `${n(paperList.length)} உண்மையான TNPSC வினாத்தாள்களின் ஒவ்வொரு வினாவும் சரியான விடை, முழு விளக்கத்துடன். படிக்க இலவசம், கணக்கு தேவையில்லை.`,
  )}</p>
<div class="hero-cta">
<a class="btn btn-lg btn-gold" href="#start">${one('Start free practice', 'இலவசப் பயிற்சி')}</a>
<a class="btn btn-lg btn-line" href="${BASE}/past-papers/">${one('Browse past papers', 'வினாத்தாள்களைப் பாருங்க')}</a>
</div>
</div>
<div class="hh-card">
<p>${one('Everything in one place', 'எல்லாம் ஒரே இடத்தில்')}</p>
<ul>${gets.map(([e, t]) => `<li>${one(e, t)}</li>`).join('')}</ul>
</div>
</div></section>
<div class="home-stats"><ul class="shell">
<li><b>${n(totalQ)}</b>${one('previous-year questions', 'முந்தைய ஆண்டு வினாக்கள்')}</li>
<li><b>${n(paperList.length)}</b>${one('TNPSC question papers', 'TNPSC வினாத்தாள்கள்')}</li>
<li><b>${n(liveUnits.length)}</b>${one('subjects to practise', 'பாடங்கள்')}</li>
<li><b>${one('Daily', 'தினசரி')}</b>${one('current affairs', 'நடப்பு நிகழ்வுகள்')}</li>
</ul></div>`
}

// The hub is the site's home page, so it is written at HUB_PATH ('/') rather
// than at `${BASE}/`: writePage still lands it on OUT/index.html — the same
// file nginx serves for `/` — but its canonical, breadcrumb and JSON-LD now
// name the root URL, which is the only one that answers (see render.mjs).
writePage(
  HUB_PATH,
  page({
    title: `TNPSC Previous Year Question Papers with Answers — Group 1, 2, 4 | ${BRAND}`,
    description:
      `${n(totalQ)} questions from the real TNPSC Group 1, Group 2 / 2A and Group 4 papers, each with its ` +
      `correct answer, in Tamil and English. Free to read — ${n(paperList.length)} papers, no sign-up needed.`,
    path: HUB_PATH,
    // No breadcrumb pill on the home page: the hero band sits right under the header.
    sidebar: [
      subjectsBox(),
      { title: one('Latest exam updates', 'சமீபத்திய தேர்வுச் செய்திகள்'), items: examUpdates() },
      papersBox(),
    ],
    sticky: { href: `${BASE}/past-papers/`, label: 'Browse papers', labelTa: 'வினாத்தாள்கள்' },
    faq: FAQ.html,
    top: homeTop(),
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'TNPSC Previous Year Question Papers with Answers',
        url: ORIGIN + HUB_PATH,
        description: `${n(totalQ)} questions from past TNPSC papers, each with its correct answer.`,
        inLanguage: ['en', 'ta'],
        publisher: { '@type': 'Organization', name: BRAND, url: ORIGIN },
        isPartOf: { '@type': 'WebSite', name: BRAND, url: ORIGIN },
      },
      FAQ.jsonLd,
    ],
    body: `${searchForm()}
<h2 class="sec reveal" id="start">${both('Start practising', 'பயிற்சியைத் தொடங்குங்க')}</h2>
<p class="sub">${both(
      'Pick one. Every question shows the correct answer and its explanation.',
      'ஒன்றைத் தேர்ந்தெடுங்க. ஒவ்வொரு வினாவிலும் சரியான விடையும் விளக்கமும் உண்டு.',
    )}</p>
<ul class="boxes reveal">
${homeBox(`${BASE}/past-papers/`, ICON.paper, ['Previous year papers', 'முந்தைய ஆண்டு வினாத்தாள்கள்'],
      ['The real Group 1, 2 / 2A and 4 papers, year by year.', 'உண்மையான குரூப் 1, 2 / 2A, 4 வினாத்தாள்கள், ஆண்டு வாரியாக.'],
      [`${n(paperList.length)} papers →`, `${n(paperList.length)} வினாத்தாள்கள் →`])}
${homeBox('#subjects', ICON.book, ['Subjects', 'பாடங்கள்'],
      ['Topic by topic: Polity, History, Science, Geography and more.', 'பாடம் வாரியாக: அரசியலமைப்பு, வரலாறு, அறிவியல், புவியியல்...'],
      [`${n(liveUnits.length)} subjects →`, `${n(liveUnits.length)} பாடங்கள் →`])}
${homeBox(GUEST_PATH + '?set=' + encodeURIComponent('paper:' + paperList[0].slug), ICON.timer, ['Free test, no sign-up', 'இலவசத் தேர்வு, கணக்கு தேவையில்லை'],
      ['20 questions from a real paper, scored with explanations.', 'உண்மையான வினாத்தாளிலிருந்து 20 வினாக்கள், விளக்கங்களுடன் மதிப்பெண்.'],
      ['Start a free test →', 'இலவசத் தேர்வைத் தொடங்கு →'])}
${homeBox(CA_PATH, ICON.news, ['Current affairs', 'நடப்பு நிகழ்வுகள்'],
      ['Updated every day for TNPSC. Read it, then test yourself.', 'TNPSC-க்காக தினமும் புதுப்பிக்கப்படுகிறது.'],
      ['Read today →', 'இன்றையதைப் படி →'])}
</ul>
${CA_STRIP_SSI}
<h2 class="sec reveal" id="papers">${both('Choose your exam', 'உங்கள் தேர்வைத் தேர்ந்தெடுங்க')}</h2>
<p class="sub">${both(
      'Each paper opens question by question, with the answer on every one.',
      'ஒவ்வொரு வினாத்தாளும் வினா வினாவாகத் திறக்கும் — ஒவ்வொன்றிலும் விடையுடன்.',
    )}</p>
${paperSections()}
<h2 class="sec reveal" id="subjects">${both('Or pick a subject', 'அல்லது ஒரு பாடத்தைத் தேர்ந்தெடுங்க')}</h2>
<p class="sub">${both(
      'Questions from every paper, sorted the way the Group 1 2026 preliminary syllabus is built.',
      'எல்லா வினாத்தாள்களிலிருந்தும் வினாக்கள், குரூப் 1 2026 முதல்நிலைப் பாடத்திட்டப்படி வரிசைப்படுத்தப்பட்டவை.',
    )}</p>
<ul class="grid reveal">${unitTiles}</ul>
<section class="about reveal" id="about">
<div>
<h2>${both('Who we are', 'நாங்கள் யார்')}</h2>
<p>${both(
      `${BRAND} is a Tamil Nadu exam-preparation platform for TNPSC aspirants. Practice, mock tests, current affairs and clear explanations, in Tamil and English, on the web and the Android app, so you do not need five different sources.`,
      `${BRAND} என்பது TNPSC தேர்வர்களுக்கான தமிழ்நாட்டுத் தேர்வுப் பயிற்சித் தளம். பயிற்சி, மாதிரித் தேர்வுகள், நடப்பு நிகழ்வுகள், தெளிவான விளக்கங்கள் அனைத்தும் தமிழிலும் ஆங்கிலத்திலும், இணையத்திலும் Android செயலியிலும் ஒரே இடத்தில்.`,
    )}</p>
</div>
<ul>
<li><a href="mailto:support@tnpscmentors.in">support@tnpscmentors.in</a></li>
<li><a href="${TELEGRAM_URL}" target="_blank" rel="noopener">Telegram</a></li>
<li><a href="${YOUTUBE_URL}" target="_blank" rel="noopener">YouTube</a></li>
<li><a href="${PLAY_STORE_URL}" target="_blank" rel="noopener">${one('Get the Android app', 'Android செயலியைப் பெறுங்க')}</a></li>
</ul>
</section>
<div class="reveal">${promo({
      heading: 'Ready for a timed mock?',
      headingTa: 'நேரக் கட்டுப்பாட்டுத் தேர்வுக்குத் தயாரா?',
      text: 'Create a free account to take timed tests in the exam pattern, check your scores and see which topics need more practice. No card needed.',
      textTa: 'இலவசக் கணக்கு தொடங்கி தேர்வு முறைப்படி நேரக் கட்டுப்பாட்டுத் தேர்வுகள் எழுதுங்க; மதிப்பெண்ணும் பலவீனமான பகுதிகளும் தெரியும். Card தேவையில்லை.',
    })}</div>`,
  }),
)
// The hub is NOT tracked here. It now lives at `/`, and a sitemap may only
// list URLs at or below its own path — this one is served from /questions/,
// so the root sitemap (public/sitemap.xml) is what carries the home page.

// ─── Keyword search ──────────────────────────────────────────────────────────
// One bilingual index of every published question that has a paper (exam +
// year), read only by the search page. Same rows and slugs as the pages, so a
// result can never point at a page that was not built. See search.mjs.

const searchRows = clean.filter((q) => q._paper && EXAMS[q.category])
write(
  'search-index.json',
  JSON.stringify({
    years: [...new Set(searchRows.map((q) => Number(q.year)))].sort((a, b) => b - a),
    q: searchRows.map((q) => indexEntry(q, EXAMS[q.category])),
  }),
)
console.log(`  search index: ${n(searchRows.length)} questions`)

// noindex and kept out of the sitemap: results are built in the browser, so to
// a crawler this is an empty page.
writePage(
  `${BASE}/search/`,
  page({
    title: `Search TNPSC previous year questions | ${BRAND}`,
    description:
      `Search ${n(searchRows.length)} TNPSC Group 1, Group 2 / 2A and Group 4 previous-year questions by keyword, ` +
      `in Tamil or English, and see which years each topic was asked.`,
    path: `${BASE}/search/`,
    crumbs: [HUB, { name: 'Search', path: `${BASE}/search/` }],
    noindex: true,
    body: `<section class="hero">
<h1>${en('Search previous year questions')}${ta('முந்தைய ஆண்டு வினாக்களில் தேடுங்க')}</h1>
${searchForm({ autofocus: true })}
</section>
<p id="qs-status" class="qs-status" role="status" aria-live="polite"></p>
<div id="qs-out"></div>
<noscript><p>${both('Search needs JavaScript. You can still browse by paper or subject.', 'தேடலுக்கு JavaScript தேவை. வினாத்தாள் அல்லது பாடம் வாரியாகப் பார்க்கலாம்.')}</p></noscript>
${SEARCH_SCRIPT}`,
  }),
)

// ─── The past-papers hub ─────────────────────────────────────────────────────

writePage(
  `${BASE}/past-papers/`,
  page({
    title: `TNPSC Previous Year Question Papers — Group 1, Group 2 / 2A, Group 4 | ${BRAND}`,
    description:
      `All ${n(paperList.length)} TNPSC previous-year papers we hold, question by question, each with its ` +
      `correct answer in Tamil and English. Free to read.`,
    path: `${BASE}/past-papers/`,
    crumbs: [HUB, PAPERS],
    sidebar: [papersBox(), subjectsBox()],
    faq: FAQ.html,
    jsonLd: [FAQ.jsonLd],
    body: `<section class="hero">
<p class="eyebrow">${both('All papers', 'அனைத்து வினாத்தாள்கள்')}</p>
<h1>${en('TNPSC previous-year question papers')}${ta('TNPSC முந்தைய ஆண்டு வினாத்தாள்கள்')}</h1>
<p class="lede">${both(
      `The real papers, question by question, each with its correct answer marked in Tamil and English. ` +
        `${n(paperList.reduce((a, p) => a + p.questions.length, 0))} questions across ${n(paperList.length)} papers, free to read.`,
      `உண்மையான வினாத்தாள்கள், வினா வினாவாக, ஒவ்வொன்றிலும் சரியான விடை குறிக்கப்பட்டு. ` +
        `${n(paperList.length)} வினாத்தாள்களில் ${n(paperList.reduce((a, p) => a + p.questions.length, 0))} வினாக்கள் — படிக்க இலவசம்.`,
    )}</p>
</section>
${paperSections()}
${promo()}`,
  }),
)
track(`${BASE}/past-papers/`, 0.8, 'weekly')

// ─── Unit and topic pages ────────────────────────────────────────────────────

// ─── Guest practice sets ─────────────────────────────────────────────────────
// Question ids per free-test set, for server/src/routes/guest.ts. Kept in
// server/_qbank (not served): the server on the box reads it from there.
const GUEST_GROUP = { pyq: 'g1', pyq2: 'g2', pyq4: 'g4' }
const guestSets = {}
const guestLabels = {}
const addSet = (set, label, labelTa, qs) => {
  guestSets[set] = qs.map((q) => q.id)
  guestLabels[set] = [label, labelTa]
}
for (const p of paperList) addSet(`paper:${p.slug}`, `${p.label} ${p.year}`, `${GROUP_TA[p.label] ?? p.label} ${p.year}`, p.questions)
function unitTestChoices(u) {
  const all = guestSets[`unit:${u.def.key}`]?.length ?? 0
  return [
    { set: `unit:${u.def.key}`, label: 'All exams', labelTa: 'எல்லாத் தேர்வுகளும்', count: all },
    ...Object.entries(GROUP_LABELS).map(([cat, g]) => ({
      set: `unit:${u.def.key}:${GUEST_GROUP[cat]}`, label: g.label, labelTa: g.labelTa,
      count: guestSets[`unit:${u.def.key}:${GUEST_GROUP[cat]}`]?.length ?? 0,
    // A subject asked in one exam only (English: Group 2) would repeat "All exams".
    })).filter((c) => c.count < all),
  ]
}
for (const u of liveUnits) {
  addSet(`unit:${u.def.key}`, u.def.en, u.def.ta, u.questions)
  for (const [cat, g] of Object.entries(GROUP_LABELS)) {
    const qs = u.questions.filter((q) => q.category === cat)
    if (qs.length) addSet(`unit:${u.def.key}:${GUEST_GROUP[cat]}`, `${u.def.en} · ${g.label}`, `${u.def.ta} · ${g.labelTa}`, qs)
  }
}
writePage(GUEST_PATH, guestRunnerPage(guestLabels))
mkdirSync(resolve(ROOT, 'server/_qbank'), { recursive: true })
writeFileSync(resolve(ROOT, 'server/_qbank/guest-sets.json'), JSON.stringify(guestSets))

for (const u of liveUnits) {
  const topicRows = u.topicList.length
    ? `<h2 class="sec">${both(`Topics in ${u.def.en}`, 'இந்தப் பாடத்தின் பிரிவுகள்')}</h2>
<ul class="rows">${u.topicList
        .map(
          (t) =>
            `<li><a class="r" href="${esc(t.path)}"><span class="q">${esc(t.name)}</span>` +
            `<span class="n">${n(t.questions.length)}</span>` +
            `<span class="go" aria-hidden="true">→</span></a></li>`,
        )
        .join('')}</ul>
<h2 class="sec">${both(`Every ${u.def.en} question`, 'அனைத்து வினாக்களும்')}</h2>`
    : ''

  writeListing({
    path: u.path,
    questions: u.questions,
    crumbs: [HUB, { name: u.def.en, path: u.path }],
    title: `TNPSC ${u.def.en} Previous Year Questions with Answers`,
    h1: `${u.def.en} — ${n(u.questions.length)} previous-year questions`,
    h1Ta: `${u.def.ta} — ${n(u.questions.length)} முந்தைய ஆண்டு வினாக்கள்`,
    lede:
      `${u.def.en} questions taken from the real TNPSC papers, each with its correct answer in Tamil and ` +
      `English and the exam and year it was asked in.` +
      (u.def.weight
        ? ` This subject carries ${u.def.weight} of the 200 questions in the Group 1 2026 preliminary paper.`
        : ''),
    ledeTa:
      `உண்மையான TNPSC வினாத்தாள்களிலிருந்து எடுக்கப்பட்ட வினாக்கள், ஒவ்வொன்றிலும் சரியான விடையுடன், ` +
      `எந்தத் தேர்வில் எந்த ஆண்டு கேட்கப்பட்டது என்பதுடன்.` +
      (u.def.weight ? ` குரூப் 1 2026 முதல்நிலைத் தேர்வின் 200 வினாக்களில் ${u.def.weight} இந்தப் பாடத்திலிருந்து.` : ''),
    eyebrow: u.def.weight ? `${u.def.weight} marks · Group 1 2026 Prelims` : 'Previous year questions',
    eyebrowTa: u.def.weight ? `${u.def.weight} மதிப்பெண் · குரூப் 1 2026` : 'முந்தைய ஆண்டு வினாக்கள்',
    stats: [
      { value: n(u.questions.length), label: 'questions', labelTa: 'வினாக்கள்' },
      ...(u.topicList.length ? [{ value: n(u.topicList.length), label: 'topics', labelTa: 'பிரிவுகள்' }] : []),
      ...(u.def.weight ? [{ value: String(u.def.weight), label: 'marks in 2026', labelTa: 'மதிப்பெண் 2026' }] : []),
    ],
    extraBody: guestCta(unitTestChoices(u)) + topicRows,
    sidebar: [subjectsBox(u.def.key), topicsBox(u), papersBox()],
  })

  for (const t of u.topicList) {
    writeListing({
      path: t.path,
      questions: t.questions,
      crumbs: [HUB, { name: u.def.en, path: u.path }, { name: t.name, path: t.path }],
      title: `${t.name} — TNPSC Previous Year Questions with Answers`,
      h1: `${t.name} — ${n(t.questions.length)} previous-year questions`,
      lede:
        `Every ${t.name} question TNPSC has asked in the papers we hold, under ${u.def.en}, with the ` +
        `correct answer marked in Tamil and English and the exam and year each one comes from. ` +
        `Each one has its explanation.`,
      ledeTa:
        `${u.def.ta} பாடத்தின் கீழ், எங்களிடம் உள்ள வினாத்தாள்களில் TNPSC கேட்ட அனைத்து வினாக்களும், ` +
        `சரியான விடை மற்றும் விளக்கத்துடன்.`,
      eyebrow: u.def.en,
      eyebrowTa: u.def.ta,
      stats: [{ value: n(t.questions.length), label: 'questions', labelTa: 'வினாக்கள்' }],
      sidebar: [topicsBox(u, t.slug), subjectsBox(u.def.key), papersBox()],
    })
  }
}

// ─── One paper ───────────────────────────────────────────────────────────────

for (const p of paperList) {
  const key = ANSWER_KEY_PAGES[p.slug]
  writeListing({
    path: p.path,
    questions: p.questions,
    numbered: p.numbered,
    showSource: false,
    crumbs: [HUB, PAPERS, { name: `${p.label} ${p.year}`, path: p.path }],
    title: `TNPSC ${p.label} ${p.year} Question Paper with Answers`,
    h1: `TNPSC ${p.label} ${p.year} — question paper with answers`,
    h1Ta: `TNPSC ${GROUP_TA[p.label] ?? p.label} ${p.year} — வினாத்தாளும் விடைகளும்`,
    lede:
      `All ${n(p.questions.length)} questions from the TNPSC ${p.label} ${p.year} paper we hold, in Tamil ` +
      `and English, each with its correct answer marked. Open any question for the full explanation.`,
    ledeTa:
      `எங்களிடம் உள்ள TNPSC ${GROUP_TA[p.label] ?? p.label} ${p.year} வினாத்தாளின் ${n(p.questions.length)} ` +
      `வினாக்களும், தமிழிலும் ஆங்கிலத்திலும், சரியான விடை குறிக்கப்பட்டு. முழு விளக்கத்துக்கு எந்த வினாவையும் திறங்க.`,
    eyebrow: `${p.label} · ${p.year}`,
    eyebrowTa: `${GROUP_TA[p.label] ?? p.label} · ${p.year}`,
    stats: [
      { value: n(p.questions.length), label: 'questions', labelTa: 'வினாக்கள்' },
      { value: String(p.year), label: 'exam year', labelTa: 'தேர்வு ஆண்டு' },
    ],
    extraBody: guestCta([{ set: `paper:${p.slug}`, label: 'Start a free test', labelTa: 'இலவசத் தேர்வைத் தொடங்கு', count: p.questions.length }]) + (key
      ? `<p class="sub">${en(
          `Looking for the key on its own? The <a href="${esc(key)}">TNPSC ${esc(p.label)} ${p.year} answer key</a> ` +
            `lists every answer in order, with a PDF to download.`,
        )}${ta(
          `விடைகள் மட்டும் வேண்டுமா? <a href="${esc(key)}">TNPSC ${esc(p.label)} ${p.year} விடைக்குறிப்பு</a> ` +
            `பக்கத்தில் எல்லா விடைகளும் வரிசையாக, PDF-உடன்.`,
        )}</p>`
      : ''),
    sidebar: [papersBox(p.slug), subjectsBox()],
  })
}

// ─── One page per question ───────────────────────────────────────────────────
// This is the page the whole archive exists for. The title is the question's own
// wording, because that is the string somebody pastes into Google.

console.log('Writing question pages…')
let done = 0
// Generic stems ("Match List I with List II…") give many pages one title; those get their paper in it.
const titleKey = (q) => plain(q.question_text, 95).toLowerCase() || q.id
const sharedTitle = new Map()
for (const u of liveUnits) for (const g of u.groups) for (const q of g.questions) sharedTitle.set(titleKey(q), (sharedTitle.get(titleKey(q)) ?? 0) + 1)
for (const u of liveUnits) {
  for (const g of u.groups) {
    const list = g.questions
    // What this group is called and where it points: its own topic page when it
    // has one, otherwise the unit it belongs to.
    const groupName = g.topic ? g.topic.name : u.def.en
    const groupPath = g.topic ? g.topic.path : u.path
    for (let i = 0; i < list.length; i++) {
      const q = list[i]
      const prev = list[i - 1]
      const next = list[i + 1]
      const url = ORIGIN + q._path
      const stem = plain(q.question_text)
      const stemTa = plain(q.question_text_ta ?? '')
      const correct = String(q.correct_answer ?? '').toUpperCase()
      const answerText = plain(q[`option_${correct.toLowerCase()}`] ?? '')

      // The questions TNPSC has asked about the same thing — a disease question
      // next to the other disease questions, not next to whatever happens to sit
      // beside it in the topic list. See similar.mjs.
      //
      // Where there is no match (a one-off question using words nothing else in
      // the bank uses) the old neighbours stand in, because this block is also
      // what gets a tree of 5,273 pages crawled past its first few hundred: every
      // page has to link onward to several others.
      const RELATED = 3
      const matched = similar.get(q.id) ?? []
      const related = [...matched]
      for (let k = 1; related.length < RELATED && k < list.length; k++) {
        for (const j of [i + k, i - k]) {
          if (j < 0 || j >= list.length || j === i || related.length >= RELATED) continue
          if (!related.some((r) => r.id === list[j].id)) related.push(list[j])
        }
      }

      const relHtml = related.length
        ? `<section class="sec-block" id="similar">
<h2>${one(
            matched.length
              ? 'Other questions TNPSC has asked on this'
              : `More ${groupName} questions`,
            matched.length ? 'இதே பொருளில் கேட்கப்பட்ட மற்ற வினாக்கள்' : 'மேலும் வினாக்கள்',
          )}</h2>
<p class="sub">${one(
            matched.length
              ? 'Picked for subject matter, not order — mostly from other exams and other years. ' +
                  'Each one with its options and the correct answer marked.'
              : 'Each one with its options, the correct answer marked, and the exam and year it was asked in.',
            matched.length
              ? 'பொருள் அடிப்படையில் தேர்ந்தெடுக்கப்பட்டவை — பெரும்பாலும் வேறு தேர்வுகள், வேறு ஆண்டுகளிலிருந்து.'
              : 'ஒவ்வொன்றும் விடைத் தேர்வுகளுடன், சரியான விடை குறிக்கப்பட்டு, எந்தத் தேர்வில் எந்த ஆண்டு கேட்கப்பட்டது என்பதுடன்.',
          )}</p>
<ul class="minis">${related.map((r) => miniQuestion(r, { source: true })).join('')}</ul>
<p class="mini-go"><a href="${esc(groupPath)}">${one(
            `All ${n(list.length)} ${groupName} questions`,
            'இந்தப் பிரிவின் அனைத்து வினாக்களும்',
          )} →</a></p>
</section>`
        : ''

      const nav =
        prev || next
          ? `<nav class="nextprev">
${prev ? `<a href="${esc(prev._path)}"><i>${both('← Previous question', '← முந்தைய வினா')}</i>${en(mathText(plain(prev.question_text, 90)))}</a>` : ''}
${next ? `<a href="${esc(next._path)}"><i>${both('Next question →', 'அடுத்த வினா →')}</i>${en(mathText(plain(next.question_text, 90)))}</a>` : ''}
</nav>`
          : ''

      const where = []
      if (q._paper) {
        where.push({
          href: q._paper.path,
          label: `TNPSC ${esc(q._paper.label)} ${q._paper.year}`,
        })
      }
      where.push({ href: u.path, label: esc(u.def.en) })
      if (g.topic) where.push({ href: g.topic.path, label: esc(g.topic.name) })

      // The page is a run of named sections rather than one block, so the
      // contents box at the top can list them, each has a heading that matches
      // how the question gets typed into a search box, and a result can link
      // straight to the part somebody wanted.
      const unitForSections = { ...u.def, path: u.path }
      const faq = questionFaq(q, { paper: q._paper, unit: unitForSections })
      const answerHtml = answerSection(q)
      // Public since 2026-12-01: the gated pages were judged thin ("Crawled - currently not indexed").
      const explanationHtml = explanationSection(q, { gate: false })
      const hasExplanation = Boolean(explanationHtml)
      const repeatHtml = repeatNotice(repeats.get(q.id) ?? [], q)

      // The contents box lists what somebody arriving from a search came for.
      // The third entry was a grid of facts about the question — its paper, its
      // subject, how it was built. True, and nobody's reason to stay: the facts
      // are already in the breadcrumb and the sidebar. It points at the other
      // questions on the same subject matter instead.
      const contents = toc([
        ...(answerHtml ? [{ id: 'answer', label: one('Answer', 'விடை') }] : []),
        ...(explanationHtml ? [{ id: 'explanation', label: one('Explanation', 'விளக்கம்') }] : []),
        ...(relHtml ? [{ id: 'similar', label: one('Similar questions', 'இதே போன்ற வினாக்கள்') }] : []),
      ])

      const body = `${questionCard(q)}
${contents}
${repeatHtml}
${answerHtml}
${explanationHtml}
${relHtml}
${faq.html}
${nav}
${promo({
        heading: 'Got this one? Try the rest as a test',
        headingTa: 'இது சரியா? மற்றவற்றைத் தேர்வாக எழுதுங்க',
        text:
          `A free account turns the other ${n(Math.max(0, list.length - 1))} previous-year questions we hold ` +
          `on ${groupName} into a timed test in the 2026 Group 1 pattern, and tracks your score and weak topics.`,
        textTa:
          `இலவசக் கணக்கில், இதே பிரிவில் உள்ள மற்ற ${n(Math.max(0, list.length - 1))} முந்தைய ஆண்டு வினாக்களையும் ` +
          `நேரக் கட்டுப்பாட்டுத் தேர்வாக எழுதலாம்; உங்கள் மதிப்பெண்ணும் பலவீனமான பகுதிகளும் கண்காணிக்கப்படும்.`,
        cta: 'Create a free account',
        ctaTa: 'இலவசக் கணக்கு தொடங்குங்க',
      })}`

      writePage(
        q._path,
        page({
          // The question's own wording first, brand last: a verbatim search has
          // to match the front of the title.
          title: sharedTitle.get(titleKey(q)) > 1 && q._paper
            ? `${plain(stem, 70)} (TNPSC ${q._paper.label} ${q._paper.year}) — ${BRAND}`
            : `${plain(stem, 95)} — ${BRAND}`,
          // No explanation = nothing beyond the answer key: kept out of the index and the sitemap.
          noindex: !hasExplanation,
          // The answer goes in the meta description because it is public and it
          // is what the searcher wanted. The explanation is not promised as
          // visible — only as available.
          // The answer goes in the description because it is public and it is
          // what the searcher wanted. The Tamil wording follows it, so a search
          // in Tamil has something in its own script to match and to show —
          // the <title> can only be one language without growing too long to
          // display, and that one is English.
          // The tail used to be "Full explanation free with a <brand> account."
          // on all 5,273 of these — the one part of the description that was
          // identical everywhere, on a set of pages whose problem was already
          // that they looked alike. It is now the opening of the explanation,
          // which is unique per question, is the thing a searcher actually came
          // for, and is text the page genuinely shows (see `excerpt`), so a
          // snippet built from it is not a promise the page then breaks.
          description:
            `${plain(stem, 130)} Ans: (${correct})${answerText ? ` ${plain(answerText, 60)}` : ''}. ` +
            `${q._paper ? `TNPSC ${q._paper.label} ${q._paper.year}. ` : ''}` +
            `${stemTa ? `${plain(stemTa, 110)} ` : ''}` +
            (excerpt(q.explanation, { max: 120, whole: 0 }).text ||
              `TNPSC previous year question with answer.`),
          path: q._path,
          crumbs: [
            HUB,
            { name: u.def.en, path: u.path },
            ...(g.topic ? [{ name: g.topic.name, path: g.topic.path }] : []),
            { name: plain(stem, 60), path: q._path },
          ],
          jsonLd: [questionJsonLd(q, url), faq.jsonLd],
          body,
          sidebar: [
            { title: one('Where this is from', 'இது எங்கிருந்து'), items: where },
            papersBox(q._paper?.slug),
          ],
          sticky: { href: '#explanation', label: 'See the explanation', labelTa: 'விளக்கம் பார்க்க' },
          math: hasMath(
            q.question_text, q.option_a, q.option_b, q.option_c, q.option_d,
            ...related.map((r) => r.question_text),
          ),
          prev: prev?._path,
          next: next?._path,
        }),
      )
      if (hasExplanation) track(q._path, 0.7, 'monthly')
      if (++done % 2000 === 0) console.log(`  ${n(done)} / ${n(clean.length)}`)
    }
  }
}
console.log(`  ${n(done)} question pages`)

// ─── Sitemaps ────────────────────────────────────────────────────────────────
// A sitemap index plus chunks, because one file cannot hold 47,000 URLs.

const today = new Date().toISOString().slice(0, 10)
const chunks = []
for (let i = 0; i < sitemapUrls.length; i += PER_SITEMAP) {
  chunks.push(sitemapUrls.slice(i, i + PER_SITEMAP))
}
chunks.forEach((chunk, i) => {
  const name = `sitemap-questions-${i + 1}.xml`
  write(
    name,
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${chunk
      .map(
        (u) =>
          `<url><loc>${esc(ORIGIN + u.path)}</loc><lastmod>${today}</lastmod>` +
          `<changefreq>${u.changefreq}</changefreq><priority>${u.priority.toFixed(1)}</priority></url>`,
      )
      .join('\n')}
</urlset>
`,
  )
})
write(
  'sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${chunks
    .map(
      (_, i) =>
        `<sitemap><loc>${ORIGIN}${BASE}/sitemap-questions-${i + 1}.xml</loc><lastmod>${today}</lastmod></sitemap>`,
    )
    .join('\n')}
</sitemapindex>
`,
)

// ─── Report ──────────────────────────────────────────────────────────────────

const unmappedCount = units.get(UNIT_OTHER.key).questions.length
const report = {
  builtAt: new Date().toISOString(),
  out: OUT,
  source: SRC,
  rowsRead: rows.length,
  published: clean.length,
  rejected: rejected.length,
  blemished: blemished.length,
  pages: filesWritten,
  urlsInSitemap: sitemapUrls.length,
  sitemapChunks: chunks.length,
  units: liveUnits.map((u) => ({
    key: u.def.key,
    name: u.def.en,
    weight2026: u.def.weight,
    questions: u.questions.length,
    topics: u.topicList.length,
  })),
  pastPapers: paperList.map((p) => ({ paper: `${p.label} ${p.year}`, questions: p.questions.length })),
  rejectedDetail: rejected,
  blemishedDetail: blemished,
}
mkdirSync(resolve(ROOT, 'server/_qbank'), { recursive: true })
writeFileSync(resolve(ROOT, 'server/_qbank/build-report.json'), JSON.stringify(report, null, 2))

console.log(`\n── built ──────────────────────────────────────────────`)
console.log(`  files           ${n(filesWritten)}`)
console.log(`  questions       ${n(clean.length)} published, ${n(rejected.length)} held back`)
console.log(`  sitemap URLs    ${n(sitemapUrls.length)} in ${chunks.length} chunk(s)`)
for (const u of report.units) {
  console.log(
    `  ${u.key.padEnd(20)} ${String(u.questions).padStart(7)} in ${String(u.topics).padStart(4)} topics` +
      (u.weight2026 ? `  (${u.weight2026} marks)` : ''),
  )
}
if (unmappedCount) {
  console.log(`\n!! ${n(unmappedCount)} questions fell into "${UNIT_OTHER.en}" — add their subject to taxonomy.mjs`)
}
if (blemished.length) {
  console.log(
    `\n   ${n(blemished.length)} published question(s) have two identical distractors — a fault in the` +
      `\n   printed paper rather than a reason to withhold them. See server/_qbank/build-report.json`,
  )
}
if (rejected.length) {
  console.log(`\n!! ${n(rejected.length)} questions were held back as unanswerable. See server/_qbank/build-report.json`)
  const bywhy = new Map()
  for (const r of rejected) {
    const k = r.why.replace(/".*"/, '"…"').replace(/[A-E] and [A-E]/, 'X and Y')
    bywhy.set(k, (bywhy.get(k) ?? 0) + 1)
  }
  for (const [k, c] of [...bywhy].sort((a, b) => b[1] - a[1])) console.log(`   ${String(c).padStart(5)}  ${k}`)
}
console.log(`\n  report          server/_qbank/build-report.json`)
console.log(`  next            see scripts/qbank/README.md to serve it`)
