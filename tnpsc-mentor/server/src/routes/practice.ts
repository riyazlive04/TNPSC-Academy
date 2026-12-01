import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { asyncH, sendDbError } from '../util.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { supabaseAdmin } from '../supabase.js'
import { FIRST_TEST_BONUS, grantFirstTestBonus } from '../lib/credits.js'

// Public practice topics (tnpscmentors.in/practicemcq-<slug>, /notespdf-<slug>,
// built by scripts/practice). The pages are public; the questions and the notes
// PDF are not in them. A signed-in visitor fetches them from here, so a free
// account is the price of the quiz and the download.
const router = Router()

// src/routes (tsx) and dist/routes (built) both sit two levels under server/.
const CONTENT = fileURLToPath(new URL('../../content/practice/', import.meta.url))
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The topic's files, or null for a bad or unknown slug (never a path outside CONTENT). */
export function topicFile(slug: unknown, ext: 'json' | 'pdf'): string | null {
  if (typeof slug !== 'string' || !SLUG.test(slug)) return null
  const file = join(CONTENT, `${slug}.${ext}`)
  return existsSync(file) ? file : null
}

// Per account, like the archive's explanation endpoint: generous for a student
// retaking the quiz, bounded so one account can't be used to mirror everything.
const limiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req as AuthedRequest).userId ?? req.ip ?? 'anon',
  message: { error: 'Too many requests — try again later.' },
})

router.get(
  '/:slug/quiz',
  requireAuth,
  limiter,
  asyncH(async (req, res) => {
    const file = topicFile(req.params.slug, 'json')
    if (!file) return res.status(404).json({ error: 'Not found' })
    const t = JSON.parse(await readFile(file, 'utf8'))
    res.set('Cache-Control', 'private, max-age=300')
    res.json({ slug: t.slug, title: t.title, title_ta: t.title_ta, questions: t.questions })
  }),
)

type PracticeQ = { n: number; answer: string }

/** Scores `answers` ({ "1": "A", ... }) against the topic's own key; anything not naming one of its questions is ignored. */
export function gradePractice(questions: PracticeQ[], answers: unknown) {
  const picks = answers && typeof answers === 'object' && !Array.isArray(answers) ? (answers as Record<string, unknown>) : {}
  let attempted = 0
  let correct = 0
  for (const q of questions) {
    const got = picks[String(q.n)]
    if (typeof got !== 'string' || !/^[A-D]$/.test(got)) continue
    attempted++
    if (got === q.answer) correct++
  }
  const total = questions.length
  return { total, attempted, correct, score: total ? Math.round((100 * correct) / total) : 0 }
}

// Records a finished attempt as a completed test_sessions row, like the CA daily
// drill (caQuestions.ts), so it counts in the app's history, Insights and streaks.
// No test_answers rows: those key on public.questions(id), which these are not.
router.post(
  '/:slug/submit',
  requireAuth,
  limiter,
  asyncH(async (req: AuthedRequest, res) => {
    const file = topicFile(req.params.slug, 'json')
    if (!file) return res.status(404).json({ error: 'Not found' })
    const t = JSON.parse(await readFile(file, 'utf8'))
    const g = gradePractice(t.questions, req.body?.answers)
    if (!g.attempted) return res.status(400).json({ error: 'Answer at least one question.' })

    const { data: session, error } = await supabaseAdmin
      .from('test_sessions')
      .insert({
        user_id: req.userId!,
        category: 'practice',
        subject: t.title,
        total_questions: g.total,
        attempted: g.attempted,
        correct: g.correct,
        score_percentage: g.score,
        passed_80_percent: g.score >= 80,
        time_limit_seconds: 0,
        // Clamped: the browser's clock is not trusted past a day.
        time_taken_seconds: Math.min(86400, Math.max(0, Math.trunc(Number(req.body?.time_taken_seconds)) || 0)),
        completed_at: new Date().toISOString(),
        status: 'completed',
      })
      .select('id')
      .single()
    if (error) return sendDbError(res, error)

    // Best-effort, as in the CA drill: neither may cost the learner their saved attempt.
    const { error: aErr } = await req.db!.rpc('increment_activity', { p_questions: g.attempted, p_tests: 1 })
    if (aErr) console.error('[practice] activity bump failed', aErr.code, aErr.message)
    const bonus = await grantFirstTestBonus(req.db!).catch((e) => {
      console.error('[practice] first-test-bonus grant failed', e)
      return null
    })

    res.json({
      session_id: session?.id ?? null,
      ...g,
      ...(bonus?.granted ? { first_test_bonus: { amount: FIRST_TEST_BONUS, balance: bonus.balance } } : {}),
    })
  }),
)

router.get(
  '/:slug/notes.pdf',
  requireAuth,
  limiter,
  (req, res) => {
    const file = topicFile(req.params.slug, 'pdf')
    if (!file) return res.status(404).json({ error: 'Not found' })
    res.set('Cache-Control', 'private, no-store')
    res.download(file, `TNPSCMentors-${req.params.slug}-notes.pdf`)
  },
)

export default router
