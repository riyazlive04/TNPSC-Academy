// Admin keyword search over the PYQ banks (build-docs/features/question-search.md).
// Same query rules as the public archive search (scripts/qbank/search.mjs):
// every word must match, "group 2" / "vao" pick the exam, a paper year filters.

export const PYQ_CATEGORIES = ['pyq', 'pyq2', 'pyq4'] as const
export type PyqCategory = (typeof PYQ_CATEGORIES)[number]

const LETTERS = ['a', 'b', 'c', 'd', 'e'] as const
export const STEM_COLS = ['question_text', 'question_text_ta']
export const OPTION_COLS = LETTERS.flatMap((L) => [`option_${L}`, `option_${L}_ta`])
export const SEARCH_COLS = [...STEM_COLS, ...OPTION_COLS]

const EXAM: Record<string, PyqCategory> = { '1': 'pyq', i: 'pyq', '2': 'pyq2', '2a': 'pyq2', ii: 'pyq2', iia: 'pyq2', '4': 'pyq4', iv: 'pyq4' }
// PYQ papers start in 2011; a 4-digit number outside this range stays a word ("1857").
const MIN_YEAR = 2010
const MAX_YEAR = 2035

export interface AdminQuery {
  words: string[]
  category: PyqCategory | null
  year: number | null
}

export function norm(s: unknown): string {
  return String(s ?? '').normalize('NFC').replace(/[​-‍﻿]/g, '').toLowerCase()
}

export function parseAdminQuery(raw: string): AdminQuery {
  let s = norm(raw).slice(0, 200)
  let category: PyqCategory | null = null
  let year: number | null = null
  s = s.replace(/(?:group|grp|குரூப்|குருப்|தொகுதி)\s*-?\s*(iia|iv|ii|i|2a|1|2|4)(?![a-z0-9])/g, (_, g: string) => {
    category = EXAM[g]
    return ' '
  })
  const words: string[] = []
  for (const part of s.split(/\s+/)) {
    // Letters, combining marks (Tamil vowel signs) and digits only: keeps LIKE
    // wildcards and PostgREST filter syntax (, . ( ) *) out of the query.
    const w = part.replace(/[^\p{L}\p{M}\p{N}]/gu, '')
    if (!w || w === 'tnpsc') continue
    if (w === 'vao') {
      category = 'pyq4'
      continue
    }
    if (/^\d{4}$/.test(w) && +w >= MIN_YEAR && +w <= MAX_YEAR) {
      year = +w
      continue
    }
    if (w.length < 2 || words.includes(w)) continue
    if (words.length < 10) words.push(w)
  }
  return { words, category, year }
}

/** PostgREST `or` filter: the word in any stem or option column, either language. */
export function wordFilter(w: string): string {
  return SEARCH_COLS.map((c) => `${c}.ilike.*${w}*`).join(',')
}

type Row = Record<string, unknown> & { year?: number | null }

/** Stem / correct-answer hits score 2, wrong-option-only hits 1 (see search.mjs). */
export function scoreRow(row: Row, words: string[]): number {
  const stem = norm(STEM_COLS.map((c) => row[c]).join(' \u0001 '))
  const ans = String(row.correct_answer ?? '').trim().toLowerCase()
  const answer = norm([row[`option_${ans}`], row[`option_${ans}_ta`]].join(' \u0001 '))
  const others = norm(
    OPTION_COLS.filter((c) => c !== `option_${ans}` && c !== `option_${ans}_ta`).map((c) => row[c]).join(' \u0001 '),
  )
  let score = 0
  for (const w of words) {
    if (stem.includes(w) || (ans && answer.includes(w))) score += 2
    else if (others.includes(w)) score += 1
  }
  return score
}

/** Newest year first, best score first within a year. */
export function rankRows<T extends Row>(rows: T[], words: string[]): T[] {
  return rows
    .map((r, i) => ({ r, i, s: scoreRow(r, words) }))
    .sort((a, b) => (b.r.year ?? 0) - (a.r.year ?? 0) || b.s - a.s || a.i - b.i)
    .map((x) => x.r)
}
