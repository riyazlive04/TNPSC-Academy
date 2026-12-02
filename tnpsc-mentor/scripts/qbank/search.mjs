// Keyword search over the published archive (build-docs/features/question-search.md).
//
// build.mjs writes one bilingual index (search-index.json); the search page
// embeds norm/parseQuery/runSearch via Function#toString, so the browser and
// the tests run the same code. Keep these three self-contained: no imports, no
// module-level references, ES5-safe syntax.
//
// shortcut: one ~870 KB-gzip index for both languages, fetched only on the
// search page; split per language or move to a server endpoint if the bank
// grows past ~15k questions.

const LETTERS = ['a', 'b', 'c', 'd', 'e']
export const EXAMS = { pyq: 1, pyq2: 2, pyq4: 4 }

/** One entry per published question:
 *  [path, exam(1|2|4), year, stemEn, stemTa, optsEn[], optsTa[], answerIndex] */
export function indexEntry(q, exam) {
  const opts = (sfx) => {
    const out = LETTERS.map((L) => String(q[`option_${L}${sfx}`] ?? '').replace(/\s+/g, ' ').trim())
    while (out.length && !out[out.length - 1]) out.pop()
    return out
  }
  const flat = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
  return [
    q._path,
    exam,
    Number(q.year),
    flat(q.question_text),
    flat(q.question_text_ta),
    opts(''),
    opts('_ta'),
    LETTERS.indexOf(String(q.correct_answer ?? '').trim().toLowerCase()),
  ]
}

export function norm(s) {
  return String(s == null ? '' : s)
    .normalize('NFC')
    .replace(/[​-‍﻿]/g, '')
    .toLowerCase()
}

/** Splits a query into text words plus an exam / year filter.
 *  `years` = the paper years in the index: only those act as a year filter, so
 *  "1857" stays a word to look for. */
export function parseQuery(raw, years) {
  var s = norm(raw).slice(0, 200)
  var exam = 0
  var year = 0
  var EX = { 1: 1, i: 1, 2: 2, '2a': 2, ii: 2, iia: 2, 4: 4, iv: 4 }
  s = s.replace(/(?:group|grp|குரூப்|குருப்|தொகுதி)\s*-?\s*(iia|iv|ii|i|2a|1|2|4)(?![a-z0-9])/g, function (_, g) {
    exam = EX[g]
    return ' '
  })
  var words = []
  var parts = s.split(/[\s,.;:!?"'()[\]{}<>/\\|*+=#&_~`^-]+/)
  for (var i = 0; i < parts.length; i++) {
    var w = parts[i]
    if (!w || w === 'tnpsc') continue
    if (w === 'vao') {
      exam = 4
      continue
    }
    if (/^\d{4}$/.test(w) && years && years.indexOf(Number(w)) >= 0) {
      year = Number(w)
      continue
    }
    if (w.length < 2 || words.indexOf(w) >= 0) continue
    if (words.length < 10) words.push(w)
  }
  return { words: words, exam: exam, year: year }
}

/** Every word must appear in the stem or an option, either language.
 *  Stem / correct-answer hits score 2, wrong-option-only hits 1: wrong options
 *  match too ("Nehru" is a distractor in many questions), so they rank lower.
 *  Sorted newest year first, best score first within a year. */
export function runSearch(index, q) {
  var hits = []
  var counts = {}
  if (!q.words.length && !q.exam && !q.year) return { hits: hits, counts: counts, total: 0 }
  for (var i = 0; i < index.length; i++) {
    var e = index[i]
    if (q.exam && e[1] !== q.exam) continue
    if (q.year && e[2] !== q.year) continue
    if (!e._s) {
      e._s = norm(e[3] + ' \u0001 ' + e[4])
      e._o = []
      e._a = ''
      for (var k = 0; k < 5; k++) {
        var o = norm((e[5][k] || '') + ' \u0001 ' + (e[6][k] || ''))
        if (k === e[7]) e._a = o
        else e._o.push(o)
      }
    }
    var score = 0
    for (var j = 0; j < q.words.length; j++) {
      var w = q.words[j]
      if (e._s.indexOf(w) >= 0 || e._a.indexOf(w) >= 0) score += 2
      else if (e._o.some(function (o) { return o.indexOf(w) >= 0 })) score += 1
      else {
        score = -1
        break
      }
    }
    if (score < 0) continue
    hits.push({ e: e, score: score, i: i })
    counts[e[2]] = (counts[e[2]] || 0) + 1
  }
  hits.sort(function (a, b) {
    return b.e[2] - a.e[2] || b.score - a.score || a.i - b.i
  })
  return { hits: hits, counts: counts, total: hits.length }
}
