import { afterEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error — plain .mjs used by the public archive build
import { indexEntry, parseQuery, runSearch, norm } from '../../scripts/qbank/search.mjs'
// @ts-expect-error — plain .mjs used by the public archive build
import { SEARCH_SCRIPT, SEARCH_MAX_SHOWN } from '../../scripts/qbank/render.mjs'

// Maps to build-docs/features/question-search.md acceptance criteria (AC n).

type Row = Record<string, unknown>
const row = (o: Row): Row => ({
  _path: '/questions/q/x/', year: 2019, correct_answer: 'A',
  question_text: '', option_a: 'a1', option_b: 'b1', option_c: 'c1', option_d: 'd1', ...o,
})
const YEARS = [2025, 2022, 2019, 2016]
const idx = () => [
  indexEntry(row({ _path: '/questions/q/vaikom-19/', year: 2019, question_text: 'Who led the Vaikom Satyagraha?', option_a: 'Periyar', option_b: 'Nehru' }), 1),
  indexEntry(row({ _path: '/questions/q/vaikom-25/', year: 2025, question_text: 'The Vaikom struggle was in', question_text_ta: 'வைக்கம் போராட்டம் நடந்த இடம்', option_a: 'Kerala', option_a_ta: 'கேரளா' }), 2),
  indexEntry(row({ _path: '/questions/q/opt-only/', year: 2025, question_text: 'Which leader went to jail in 1924?', option_a: 'Gandhi', option_b: 'Vaikom hero', correct_answer: 'A' }), 2),
  indexEntry(row({ _path: '/questions/q/answer-hit/', year: 2025, question_text: 'Where was the temple entry protest?', option_a: 'Madurai', option_b: 'Vaikom', correct_answer: 'B' }), 2),
  indexEntry(row({ _path: '/questions/q/g4/', year: 2016, question_text: 'Article 356 deals with', option_a: 'President rule' }), 4),
]
const paths = (r: { hits: { e: unknown[] }[] }) => r.hits.map((h) => h.e[0])

describe('indexEntry', () => {
  it('drops trailing empty options and stores the answer as an index', () => {
    const e = indexEntry(row({ option_d: '', correct_answer: 'c' }), 1)
    expect(e[5]).toEqual(['a1', 'b1', 'c1'])
    expect(e[7]).toBe(2)
    expect(indexEntry(row({ correct_answer: null }), 1)[7]).toBe(-1)
  })
})

describe('parseQuery', () => {
  it('AC9: reads exam and a known paper year as filters', () => {
    expect(parseQuery('Vaikom 2019 group 2', YEARS)).toEqual({ words: ['vaikom'], exam: 2, year: 2019 })
    expect(parseQuery('Group-2A history', YEARS).exam).toBe(2)
    expect(parseQuery('group IV', YEARS).exam).toBe(4)
    expect(parseQuery('VAO questions', YEARS)).toEqual({ words: ['questions'], exam: 4, year: 0 })
    expect(parseQuery('குரூப் 1 வைக்கம்', YEARS)).toEqual({ words: ['வைக்கம்'], exam: 1, year: 0 })
  })
  it('keeps a year that is not a paper year as a word (1857)', () => {
    expect(parseQuery('revolt 1857', YEARS)).toEqual({ words: ['revolt', '1857'], exam: 0, year: 0 })
  })
  it('drops 1-letter words, "tnpsc", duplicates and caps at 10 words', () => {
    expect(parseQuery('a TNPSC Vaikom vaikom', YEARS).words).toEqual(['vaikom'])
    expect(parseQuery('aa bb cc dd ee ff gg hh ii jj kk ll', YEARS).words).toHaveLength(10)
  })
  it('normalises case, zero-width characters and Unicode form', () => {
    expect(parseQuery('VAI​KOM', YEARS).words).toEqual(['vaikom'])
    expect(norm('Café')).toBe(norm('Café'))
  })
})

describe('runSearch', () => {
  it('empty query returns nothing', () => {
    expect(runSearch(idx(), parseQuery('', YEARS)).total).toBe(0)
  })
  it('AC2/AC3: finds stem, answer and option hits; newest year first; per-year counts', () => {
    const r = runSearch(idx(), parseQuery('vaikom', YEARS))
    expect(r.total).toBe(4)
    expect(r.counts).toEqual({ 2025: 3, 2019: 1 })
    expect(r.hits.map((h: { e: unknown[] }) => h.e[2])).toEqual([2025, 2025, 2025, 2019])
  })
  it('ranks stem/answer hits above wrong-option-only hits within a year', () => {
    const r = runSearch(idx(), parseQuery('vaikom', YEARS))
    expect(paths(r).slice(0, 3)).toEqual(['/questions/q/vaikom-25/', '/questions/q/answer-hit/', '/questions/q/opt-only/'])
  })
  it('AC4: every word must match (AND), in either language', () => {
    expect(paths(runSearch(idx(), parseQuery('vaikom periyar', YEARS)))).toEqual(['/questions/q/vaikom-19/'])
    expect(paths(runSearch(idx(), parseQuery('வைக்கம் கேரளா', YEARS)))).toEqual(['/questions/q/vaikom-25/'])
    expect(runSearch(idx(), parseQuery('vaikom zebra', YEARS)).total).toBe(0)
  })
  it('AC9: exam and year filters narrow the results; filters alone list that paper', () => {
    expect(paths(runSearch(idx(), parseQuery('vaikom 2019', YEARS)))).toEqual(['/questions/q/vaikom-19/'])
    expect(paths(runSearch(idx(), parseQuery('vaikom group 1', YEARS)))).toEqual(['/questions/q/vaikom-19/'])
    expect(paths(runSearch(idx(), parseQuery('group 4', YEARS)))).toEqual(['/questions/q/g4/'])
  })
})

// The real embedded script, run against minimal DOM stubs.
async function runClient(query: string, fetchImpl: () => Promise<unknown>) {
  const el = () => ({ value: '', textContent: '', innerHTML: '' })
  const els: Record<string, ReturnType<typeof el>> = { 'qs-q': el(), 'qs-status': el(), 'qs-out': el() }
  vi.stubGlobal('document', { getElementById: (id: string) => els[id] })
  vi.stubGlobal('location', { search: '?q=' + encodeURIComponent(query) })
  const fetchMock = vi.fn(fetchImpl)
  vi.stubGlobal('fetch', fetchMock)
  new Function(SEARCH_SCRIPT.replace(/^<script>|<\/script>$/g, ''))()
  await new Promise((r) => setTimeout(r, 0))
  return { els, fetchMock }
}
const ok = (data: unknown) => () => Promise.resolve({ ok: true, json: () => Promise.resolve(data) })

describe('search page client', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('AC8: no query, no index download', async () => {
    const { fetchMock, els } = await runClient('', ok({ years: YEARS, q: idx() }))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(els['qs-status'].innerHTML).toBe('')
  })
  it('AC2/AC3: renders year chips, year headings, links and answers', async () => {
    const { els, fetchMock } = await runClient('vaikom', ok({ years: YEARS, q: idx() }))
    expect(fetchMock).toHaveBeenCalledWith('/questions/search-index.json')
    expect(els['qs-q'].value).toBe('vaikom')
    expect(els['qs-status'].innerHTML).toContain('4 questions for “vaikom” in 2 years')
    const html = els['qs-out'].innerHTML
    expect(html.indexOf('href="#y2025">2025 · 3')).toBeLessThan(html.indexOf('href="#y2019">2019 · 1'))
    expect(html).toContain('<h2 class="qs-y" id="y2019">')
    expect(html).toContain('href="/questions/q/vaikom-19/"')
    expect(html).toContain('<mark>Vaikom</mark>')
    expect(html).toContain('Answer')
  })
  it('escapes the query and the data (no HTML injection)', async () => {
    const evil = indexEntry(row({ _path: '/questions/q/e/', question_text: '<img src=x onerror=alert(1)> vaikom' }), 1)
    const { els } = await runClient('<b>vaikom', ok({ years: YEARS, q: [evil] }))
    expect(els['qs-status'].innerHTML).toContain('&lt;b&gt;vaikom')
    expect(els['qs-out'].innerHTML).not.toContain('<img')
    expect(els['qs-out'].innerHTML).toContain('&lt;img')
  })
  it('no matches and too-short queries get a message', async () => {
    expect((await runClient('zebra', ok({ years: YEARS, q: idx() }))).els['qs-status'].innerHTML).toContain('No questions found')
    expect((await runClient('x', ok({ years: YEARS, q: idx() }))).els['qs-status'].innerHTML).toContain('at least two letters')
  })
  it('caps the list and says so', async () => {
    const many = Array.from({ length: SEARCH_MAX_SHOWN + 5 }, (_, i) =>
      indexEntry(row({ _path: `/questions/q/n${i}/`, question_text: 'vaikom' }), 1))
    const { els } = await runClient('vaikom', ok({ years: YEARS, q: many }))
    expect(els['qs-out'].innerHTML.match(/<li><a class="st"/g)).toHaveLength(SEARCH_MAX_SHOWN)
    expect(els['qs-out'].innerHTML).toContain(`Showing the first ${SEARCH_MAX_SHOWN} of ${SEARCH_MAX_SHOWN + 5}`)
  })
  it('index download failure shows a retry message', async () => {
    const { els } = await runClient('vaikom', () => Promise.resolve({ ok: false, status: 500 }))
    expect(els['qs-status'].innerHTML).toContain('Could not load the search')
  })
})
