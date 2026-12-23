import { Router, type Request } from 'express'
import rateLimit from 'express-rate-limit'
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { asyncH, sendDbError } from '../util.js'
import { config } from '../config.js'
import { supabaseAdmin } from '../supabase.js'

// Guest practice (build-docs/features/guest-practice.md): a logged-out visitor
// on the public archive takes up to GUEST_TESTS free 20-question tests from the
// previous-year banks, then must sign up. A sign-up nudge, not a paywall: a new
// cookie (incognito) gets 3 more, bounded by the per-IP daily cap. No auth, no
// credits; these questions and answers are already public on the archive.
const router = Router()

export const GUEST_TESTS = 3
export const GUEST_SIZE = 20
const IP_DAILY_CAP = 15
const PYQ_BANKS = ['pyq', 'pyq2', 'pyq4']
const COOKIE = 'tm_guest'
const ATTEMPT_TTL_MS = 3 * 60 * 60 * 1000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LETTERS = ['A', 'B', 'C', 'D', 'E']

// Written by scripts/qbank/build.mjs: { "paper:group-2-2024": [question ids], "unit:<key>[:g1|g2|g4]": [...] }.
// src/routes (tsx) and dist/routes (built) both sit two levels under server/.
const SETS_FILE = fileURLToPath(new URL('../../_qbank/guest-sets.json', import.meta.url))
let sets: { mtime: number; data: Record<string, string[]> } | null = null
function guestSets(): Record<string, string[]> {
  const mtime = statSync(SETS_FILE).mtimeMs
  if (sets?.mtime !== mtime) sets = { mtime, data: JSON.parse(readFileSync(SETS_FILE, 'utf8')) }
  return sets.data
}

const sign = (payload: string) =>
  createHmac('sha256', config.supabaseServiceKey).update(`guest.${payload}`).digest('base64url')

/** An opaque token naming the drawn question ids, valid for 3 hours. */
export function issueAttempt(ids: string[], now = Date.now()): string {
  const payload = `${Buffer.from(ids.join(',')).toString('base64url')}.${now + ATTEMPT_TTL_MS}`
  return `${payload}.${sign(payload)}`
}

/** The ids, 'expired', or null for anything malformed or tampered. */
export function readAttempt(token: unknown, now = Date.now()): string[] | 'expired' | null {
  const parts = typeof token === 'string' ? token.split('.') : []
  if (parts.length !== 3) return null
  const [ids, exp, sig] = parts
  const a = Buffer.from(sig)
  const b = Buffer.from(sign(`${ids}.${exp}`))
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  if (!(Number(exp) > now)) return 'expired'
  const list = Buffer.from(ids, 'base64url').toString().split(',')
  return list.every((id) => UUID.test(id)) ? list : null
}

/** Up to `n` ids picked at random (partial Fisher-Yates; the input is not changed). */
export function sample<T>(list: T[], n: number): T[] {
  const a = list.slice()
  const k = Math.min(n, a.length)
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(Math.random() * (a.length - i))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a.slice(0, k)
}

/** Scores `answers` ({ "<question id>": "B" }) against the bank's key; anything else is ignored. */
export function gradeGuest(keys: { id: string; correct_answer: string | null }[], answers: unknown) {
  const picks = answers && typeof answers === 'object' && !Array.isArray(answers) ? (answers as Record<string, unknown>) : {}
  let attempted = 0
  let correct = 0
  for (const q of keys) {
    const got = picks[q.id]
    if (typeof got !== 'string' || !LETTERS.includes(got)) continue
    attempted++
    if (got === String(q.correct_answer ?? '').trim().toUpperCase()) correct++
  }
  const total = keys.length
  return { total, attempted, correct, score: total ? Math.round((100 * correct) / total) : 0 }
}

const guestOf = (req: Request): string | null => {
  const v = req.cookies?.[COOKIE]
  return typeof v === 'string' && UUID.test(v) ? v : null
}
const ipHash = (req: Request) =>
  createHash('sha256').update(`${config.supabaseServiceKey}:${req.ip ?? ''}`).digest('hex').slice(0, 32)

// shortcut: in-memory per process (4 PM2 workers ⇒ up to 4×); the real caps are the DB counters.
// Keyed per browser (quiz needs the cookie) or per test (grade needs the token), never per IP:
// Jio's carrier NAT puts thousands of students behind one address. /status has no limiter for
// the same reason; it is one indexed read.
const limiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => guestOf(req) ?? (String(req.body?.attempt ?? '').slice(-43) || req.ip || 'anon'),
  message: { error: 'Too many requests — try again later.' },
})

// Sets the guest cookie if missing and says how many free tests are left.
router.get(
  '/status',
  asyncH(async (req, res) => {
    let id = guestOf(req)
    if (!id) {
      id = randomUUID()
      res.cookie(COOKIE, id, {
        httpOnly: true,
        secure: config.isProd,
        sameSite: 'lax',
        maxAge: 90 * 24 * 60 * 60 * 1000,
        path: '/api/guest',
      })
    }
    const { data, error } = await supabaseAdmin.from('guest_test_usage').select('tests_used').eq('guest_id', id).maybeSingle()
    if (error) return sendDbError(res, error)
    const used = data?.tests_used ?? 0
    res.set('Cache-Control', 'no-store')
    res.json({ used, limit: GUEST_TESTS, left: Math.max(0, GUEST_TESTS - used), size: GUEST_SIZE })
  }),
)

const DISPLAY =
  'id, question_text, question_text_ta, option_a, option_b, option_c, option_d, option_e, ' +
  'option_a_ta, option_b_ta, option_c_ta, option_d_ta, option_e_ta, images, option_images'

// Draws one test and counts it (charge-at-start, like credits). No answers in the response.
router.post(
  '/quiz',
  limiter,
  asyncH(async (req, res) => {
    const guest = guestOf(req)
    // No cookie means cookies are blocked: no way to count, so no free tests.
    if (!guest) return res.status(400).json({ error: 'guest_cookie' })
    const set = req.body?.set
    let pool: string[] | undefined
    try {
      pool = typeof set === 'string' && Object.hasOwn(guestSets(), set) ? guestSets()[set] : undefined
    } catch (e) {
      console.error('[guest] guest-sets.json unreadable', e)
      return res.status(503).json({ error: 'Practice is not available right now.' })
    }
    if (!pool?.length) return res.status(400).json({ error: 'Unknown question set.' })

    // A few spare ids cover rows retired since the archive was built.
    const { data: rows, error } = await supabaseAdmin
      .from('questions')
      .select(DISPLAY)
      .in('id', sample(pool, GUEST_SIZE + 5))
      .in('category', PYQ_BANKS)
      .eq('active', true)
    if (error) return sendDbError(res, error)
    const questions = ((rows ?? []) as unknown as { id: string }[]).slice(0, GUEST_SIZE)
    if (!questions.length) return res.status(404).json({ error: 'No questions found for this set.' })

    const { data: used, error: uErr } = await supabaseAdmin.rpc('guest_take_test', {
      p_guest: guest,
      p_ip: ipHash(req),
      p_limit: GUEST_TESTS,
      p_ip_limit: IP_DAILY_CAP,
    })
    if (uErr) return sendDbError(res, uErr)
    if (used === -1) return res.status(402).json({ error: 'guest_limit', used: GUEST_TESTS, limit: GUEST_TESTS })
    if (used === -2) return res.status(429).json({ error: 'guest_ip_limit' })

    res.set('Cache-Control', 'no-store')
    res.json({
      attempt: issueAttempt(questions.map((q) => q.id)),
      used,
      left: Math.max(0, GUEST_TESTS - used),
      questions,
    })
  }),
)

// Grades a drawn test. The answers and explanations leave the server only here.
router.post(
  '/grade',
  limiter,
  asyncH(async (req, res) => {
    const ids = readAttempt(req.body?.attempt)
    if (ids === 'expired') return res.status(410).json({ error: 'attempt_expired' })
    if (!ids) return res.status(400).json({ error: 'Invalid attempt.' })
    const { data, error } = await supabaseAdmin
      .from('questions')
      .select('id, correct_answer, explanation, explanation_ta')
      .in('id', ids)
      .in('category', PYQ_BANKS)
    if (error) return sendDbError(res, error)
    const keys = data ?? []
    res.set('Cache-Control', 'no-store')
    res.json({
      ...gradeGuest(keys, req.body?.answers),
      results: keys.map((q) => ({
        id: q.id,
        answer: String(q.correct_answer ?? '').trim().toUpperCase(),
        explanation: q.explanation,
        explanation_ta: q.explanation_ta,
      })),
    })
  }),
)

export default router
