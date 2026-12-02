import { Router } from 'express'
import { asyncH, sendDbError } from '../util.js'
import { requireAuth, requireAdmin, type AuthedRequest } from '../middleware/auth.js'
import { notifyReportResolved } from '../lib/reportResolved.js'
import { supabaseAdmin } from '../supabase.js'
import { PYQ_CATEGORIES, SEARCH_COLS, parseAdminQuery, rankRows, wordFilter } from '../lib/questionSearch.js'

const router = Router()

// All admin routes require an authenticated admin. The underlying RPCs are also
// is_admin()-gated server-side, so this is defence in depth, not the only gate.
router.use(requireAuth, requireAdmin)

// ─── POST /api/admin/questions/list ──────────────────────────────────────────
router.post(
  '/questions/list',
  asyncH(async (req: AuthedRequest, res) => {
    // admin_list_questions itself hard-caps at 500 rows server-side (see
    // supabase/admin_list_filters.sql), but clamp any client-supplied
    // limit/pageSize here too — same defensive pattern as /question-reports'
    // `limit` clamp above — so a stray huge value is never trusted as-is.
    const config: Record<string, unknown> = { ...(req.body?.config ?? {}) }
    if ('limit' in config) {
      config.limit = Math.min(Math.max(Math.trunc(Number(config.limit)) || 500, 1), 500)
    }
    if ('pageSize' in config) {
      config.pageSize = Math.min(Math.max(Math.trunc(Number(config.pageSize)) || 500, 1), 500)
    }
    const { data, error } = await req.db!.rpc('admin_list_questions', { p_config: config })
    if (error) return sendDbError(res, error)
    res.json({ questions: data ?? [] })
  })
)

// ─── GET /api/admin/questions/search?q= ──────────────────────────────────────
// Keyword search across the PYQ banks, inactive rows included (admins fix those
// too). Service-role read: `authenticated` has no SELECT on correct_answer, and
// requireAdmin above is the gate. Light columns first (paged past PostgREST's
// 1,000-row cap) for exact per-year counts + ranking, then full rows for the top.
const SEARCH_SHOWN = 200
const SEARCH_PAGE = 1000
const SEARCH_MAX_SCAN = 10000
router.get(
  '/questions/search',
  asyncH(async (req: AuthedRequest, res) => {
    const raw = typeof req.query.q === 'string' ? req.query.q : ''
    if (raw.length > 200) return res.status(400).json({ error: 'Search is too long (200 characters max).' })
    const q = parseAdminQuery(raw)
    if (!q.words.length && !q.category && !q.year) {
      return res.status(400).json({ error: 'Type at least two letters.' })
    }
    const light = ['id', 'year', 'correct_answer', ...SEARCH_COLS].join(', ')
    const rows: Record<string, unknown>[] = []
    for (let from = 0; from < SEARCH_MAX_SCAN; from += SEARCH_PAGE) {
      let query = supabaseAdmin
        .from('questions')
        .select(light)
        .in('category', q.category ? [q.category] : [...PYQ_CATEGORIES])
        .order('id')
        .range(from, from + SEARCH_PAGE - 1)
      if (q.year) query = query.eq('year', q.year)
      for (const w of q.words) query = query.or(wordFilter(w))
      const { data, error } = await query
      if (error) return sendDbError(res, error)
      rows.push(...((data ?? []) as unknown as Record<string, unknown>[]))
      if (!data || data.length < SEARCH_PAGE) break
    }
    const counts: Record<number, number> = {}
    for (const r of rows) counts[Number(r.year) || 0] = (counts[Number(r.year) || 0] ?? 0) + 1
    const topIds = rankRows(rows as { year?: number | null }[], q.words)
      .slice(0, SEARCH_SHOWN)
      .map((r) => (r as { id: string }).id)
    let questions: Record<string, unknown>[] = []
    if (topIds.length) {
      const { data, error } = await supabaseAdmin.from('questions').select('*').in('id', topIds)
      if (error) return sendDbError(res, error)
      const byId = new Map((data ?? []).map((r) => [r.id as string, r]))
      questions = topIds.map((id) => byId.get(id)).filter((r): r is Record<string, unknown> => !!r)
    }
    res.json({ total: rows.length, counts, questions, truncated: rows.length >= SEARCH_MAX_SCAN })
  })
)

// ─── POST /api/admin/questions ───────────────────────────────────────────────
// Create or update one question (blank id => insert).
router.post(
  '/questions',
  asyncH(async (req: AuthedRequest, res) => {
    const draft = req.body?.draft
    if (!draft) return res.status(400).json({ error: 'draft is required' })
    const { data, error } = await req.db!.rpc('admin_upsert_question', { p: draft })
    if (error) return sendDbError(res, error)
    res.json({ question: data })
  })
)

// ─── POST /api/admin/questions/active ────────────────────────────────────────
// Enable/disable a single question for students (toggles questions.active).
// active=false hides it from quizzes/revision but keeps it in the admin bank.
router.post(
  '/questions/active',
  asyncH(async (req: AuthedRequest, res) => {
    const { id, active } = req.body ?? {}
    if (!id || typeof active !== 'boolean') {
      return res.status(400).json({ error: 'id and active (boolean) are required' })
    }
    const { data, error } = await req.db!.rpc('admin_set_question_active', { p_id: id, p_active: active })
    if (error) return sendDbError(res, error)
    res.json({ question: data })
  })
)

// ─── DELETE /api/admin/questions/:id ─────────────────────────────────────────
router.delete(
  '/questions/:id',
  asyncH(async (req: AuthedRequest, res) => {
    const { error } = await req.db!.rpc('admin_delete_question', { p_id: req.params.id })
    if (error) return sendDbError(res, error)
    res.json({ ok: true })
  })
)

// ─── POST /api/admin/questions/bulk ──────────────────────────────────────────
// Bulk insert a chunk of questions (used by the CSV/JSON importer).
router.post(
  '/questions/bulk',
  asyncH(async (req: AuthedRequest, res) => {
    const rows = req.body?.rows
    if (!Array.isArray(rows)) return res.status(400).json({ error: 'rows[] is required' })
    // Cap the chunk size — the importer should page large files; an unbounded
    // array would balloon RPC work/memory in one request.
    if (rows.length > 500) {
      return res.status(400).json({ error: 'Too many rows (max 500 per request).' })
    }
    const { data, error } = await req.db!.rpc('admin_bulk_insert_questions', { p: rows })
    if (error) return sendDbError(res, error)
    res.json({ result: data ?? null })
  })
)

// ─── Question reports (student "mark for correction" triage) ─────────────────
// Students flag questions during a test (see /api/feedback/question-report);
// these routes let admins + superadmins read those flags, jump to the offending
// question, and resolve / dismiss them. The RPCs are is_admin()-gated server-side.

// GET /api/admin/question-reports?status=open|resolved|dismissed&limit=
router.get(
  '/question-reports',
  asyncH(async (req: AuthedRequest, res) => {
    const status = req.query.status ? String(req.query.status) : 'open'
    if (!['open', 'resolved', 'dismissed'].includes(status)) {
      return res.status(400).json({ error: `Invalid status: ${status}` })
    }
    const limit = Math.min(Math.max(Math.trunc(Number(req.query.limit)) || 200, 1), 1000)
    const { data, error } = await req.db!.rpc('admin_list_question_reports', {
      p_status: status,
      p_limit: limit,
    })
    if (error) return sendDbError(res, error)
    res.json({ reports: data ?? [] })
  })
)

// GET /api/admin/question-reports/count — number of currently-open reports.
router.get(
  '/question-reports/count',
  asyncH(async (req: AuthedRequest, res) => {
    const { data, error } = await req.db!.rpc('admin_count_open_reports')
    if (error) return sendDbError(res, error)
    res.json({ count: data ?? 0 })
  })
)

// POST /api/admin/question-reports/status — set triage state for one question.
router.post(
  '/question-reports/status',
  asyncH(async (req: AuthedRequest, res) => {
    const questionId = String(req.body?.questionId ?? '').trim()
    const status = String(req.body?.status ?? '')
    const note: string | null = req.body?.note?.toString().slice(0, 1000).trim() || null
    if (!questionId) return res.status(400).json({ error: 'questionId is required' })
    if (!['open', 'resolved', 'dismissed'].includes(status)) {
      return res.status(400).json({ error: `Invalid status: ${status}` })
    }
    const { data, error } = await req.db!.rpc('admin_set_report_status', {
      p_question_id: questionId,
      p_status: status,
      p_note: note,
    })
    if (error) return sendDbError(res, error)

    // Close the loop with the students who flagged it. Awaited so the console can
    // report how many were messaged; the helper never throws, so a notification
    // failure can't turn a successful triage into an error response.
    const notified = status === 'resolved' ? await notifyReportResolved(questionId, note) : 0
    res.json({ status: data, notified })
  })
)

export default router
