import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { asyncH } from '../util.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'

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
