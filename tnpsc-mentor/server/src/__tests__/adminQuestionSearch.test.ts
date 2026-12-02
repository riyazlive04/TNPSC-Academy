import type { AddressInfo } from 'node:net'
import express from 'express'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { parseAdminQuery, rankRows, wordFilter, SEARCH_COLS } from '../lib/questionSearch.js'

// Maps to build-docs/features/question-search.md, admin acceptance criterion AC10
// plus the shared AC2/AC3/AC4/AC9 query rules.

type Row = Record<string, unknown>
const ROWS: Row[] = []
const add = (o: Row) => ROWS.push({
  id: `id-${String(ROWS.length).padStart(5, '0')}`, category: 'pyq', year: 2019, active: true, correct_answer: 'A',
  question_text: '', question_text_ta: null, option_a: 'a', option_b: 'b', option_c: 'c', option_d: 'd',
  option_e: null, option_a_ta: null, option_b_ta: null, option_c_ta: null, option_d_ta: null, option_e_ta: null,
  explanation: 'full row only', ...o,
})
add({ question_text: 'Who led the Vaikom Satyagraha?', option_a: 'Periyar', year: 2019 })
add({ question_text: 'Vaikom struggle took place in', category: 'pyq2', year: 2025, active: false })
add({ question_text: 'Who went to jail in 1924?', option_b: 'Vaikom hero', category: 'pyq2', year: 2025 })
add({ question_text: 'வைக்கம் போராட்டம்', category: 'pyq4', year: 2016 })
add({ question_text: 'A mock question about Vaikom', category: 'mock', year: 2025 })
for (let i = 0; i < 1500; i++) add({ question_text: `Common word ${i}`, year: 2011 + (i % 3) })

// In-memory stand-in for the PostgREST builder: applies in/eq/or(ilike)/order/range.
vi.mock('../supabase.js', () => {
  const like = (v: unknown, w: string) => String(v ?? '').toLowerCase().includes(w.toLowerCase())
  const from = () => {
    const f: ((r: Row) => boolean)[] = []
    let cols = '*'
    let range: [number, number] | null = null
    const b = {
      select: (c: string) => { cols = c; return b },
      in: (k: string, vs: unknown[]) => { f.push((r) => vs.includes(r[k])); return b },
      eq: (k: string, v: unknown) => { f.push((r) => r[k] === v); return b },
      or: (expr: string) => {
        const parts = expr.split(',').map((p) => p.match(/^(\w+)\.ilike\.\*(.+)\*$/)!)
        f.push((r) => parts.some(([, c, w]) => like(r[c], w)))
        return b
      },
      order: () => b,
      range: (a: number, z: number) => { range = [a, z]; return b },
      then: (ok: (v: unknown) => void) => {
        let data = ROWS.filter((r) => f.every((fn) => fn(r))).sort((x, y) => String(x.id).localeCompare(String(y.id)))
        if (range) data = data.slice(range[0], range[1] + 1)
        if (cols !== '*') {
          const keep = cols.split(',').map((s) => s.trim())
          data = data.map((r) => Object.fromEntries(keep.map((k) => [k, r[k]])))
        }
        ok({ data, error: null })
      },
    }
    return b
  }
  return { supabaseAdmin: { from } }
})
vi.mock('../middleware/auth.js', () => ({
  requireAuth: (req: { headers: Record<string, string>; userId?: string }, res: { status: (n: number) => { json: (b: unknown) => void } }, next: () => void) =>
    req.headers['x-role'] ? ((req.userId = 'u1'), next()) : res.status(401).json({ error: 'Not authenticated' }),
  requireAdmin: (req: { headers: Record<string, string> }, res: { status: (n: number) => { json: (b: unknown) => void } }, next: () => void) =>
    req.headers['x-role'] === 'admin' ? next() : res.status(403).json({ error: 'Admins only' }),
}))
vi.mock('../lib/reportResolved.js', () => ({ notifyReportResolved: vi.fn() }))

let base = ''
let server: ReturnType<express.Express['listen']>
beforeAll(async () => {
  const { default: admin } = await import('../routes/admin.js')
  const app = express()
  app.use('/api/admin', admin)
  await new Promise<void>((r) => { server = app.listen(0, r) })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/admin/questions/search`
})
afterAll(() => { server.close() })
const get = (q: string, role = 'admin') =>
  fetch(`${base}?q=${encodeURIComponent(q)}`, { headers: { 'x-role': role } })
type Res = { total: number; counts: Record<string, number>; questions: Row[] }
const search = async (q: string) => (await (await get(q)).json()) as Res

describe('parseAdminQuery', () => {
  it('reads exam + year filters and keeps other numbers as words', () => {
    expect(parseAdminQuery('Vaikom 2019 group 2A')).toEqual({ words: ['vaikom'], category: 'pyq2', year: 2019 })
    expect(parseAdminQuery('VAO revolt 1857')).toEqual({ words: ['revolt', '1857'], category: 'pyq4', year: null })
    expect(parseAdminQuery('குரூப் 1 வைக்கம்')).toEqual({ words: ['வைக்கம்'], category: 'pyq', year: null })
  })
  it('strips LIKE wildcards and PostgREST syntax from words', () => {
    expect(parseAdminQuery('50%,x.or(id.eq.1) a_b*').words).toEqual(['50xorideq1', 'ab'])
    expect(wordFilter('vaikom').split(',')).toHaveLength(SEARCH_COLS.length)
  })
  it('caps at 10 words and drops 1-letter words and duplicates', () => {
    expect(parseAdminQuery('a b vaikom Vaikom').words).toEqual(['vaikom'])
    expect(parseAdminQuery('aa bb cc dd ee ff gg hh ii jj kk').words).toHaveLength(10)
  })
  it('ranks newest year first, stem/answer hits above option-only hits', () => {
    const rows = [
      { year: 2025, question_text: 'x', option_b: 'vaikom', correct_answer: 'A' },
      { year: 2019, question_text: 'vaikom', correct_answer: 'A' },
      { year: 2025, question_text: 'y', option_b: 'vaikom', correct_answer: 'B' },
    ]
    expect(rankRows(rows, ['vaikom']).map((r) => `${r.year}${r.option_b ? r.correct_answer : ''}`)).toEqual(['2025B', '2025A', '2019'])
  })
})

describe('GET /api/admin/questions/search', () => {
  it('AC10: non-admins are refused', async () => {
    expect((await fetch(`${base}?q=vaikom`)).status).toBe(401)
    expect((await get('vaikom', 'user')).status).toBe(403)
  })
  it('AC10: PYQ only, inactive rows included, full rows, ranked, per-year counts', async () => {
    const r = await search('vaikom')
    expect(r.total).toBe(3)
    expect(r.counts).toEqual({ 2025: 2, 2019: 1 })
    expect(r.questions.map((q: Row) => q.question_text)).toEqual([
      'Vaikom struggle took place in', 'Who went to jail in 1924?', 'Who led the Vaikom Satyagraha?',
    ])
    expect(r.questions[0].active).toBe(false)
    expect(r.questions[0].explanation).toBe('full row only')
  })
  it('AC4/AC9: Tamil words and exam/year filters', async () => {
    expect((await search('வைக்கம்')).questions.map((q: Row) => q.category)).toEqual(['pyq4'])
    expect((await search('vaikom 2019')).total).toBe(1)
    expect((await search('vaikom group 2')).total).toBe(2)
  })
  it('pages past the 1,000-row cap: exact total and counts, 200 rows returned', async () => {
    const r = await search('common word')
    expect(r.total).toBe(1500)
    expect(r.counts).toEqual({ 2011: 500, 2012: 500, 2013: 500 })
    expect(r.questions).toHaveLength(200)
    expect(r.questions[0].year).toBe(2013)
  })
  it('rejects empty, too-short and too-long queries', async () => {
    expect((await get('')).status).toBe(400)
    expect((await get('x')).status).toBe(400)
    expect((await get('x'.repeat(201))).status).toBe(400)
  })
})
