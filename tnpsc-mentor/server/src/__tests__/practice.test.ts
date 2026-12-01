import { describe, expect, it } from 'vitest'
import { gradePractice, topicFile } from '../routes/practice.js'

// The recorded score must come from the topic's own key, never from what the browser claims.
describe('practice gradePractice', () => {
  const qs = [{ n: 1, answer: 'A' }, { n: 2, answer: 'B' }, { n: 3, answer: 'C' }, { n: 4, answer: 'D' }]
  it('scores correct, wrong and unanswered questions', () => {
    expect(gradePractice(qs, { 1: 'A', 2: 'C', 3: 'C' })).toEqual({ total: 4, attempted: 3, correct: 2, score: 50 })
  })
  it('ignores padded, invalid and non-object answers', () => {
    expect(gradePractice(qs, { 1: 'A', 9: 'A', 2: 'b', 3: 'E', 4: ['D'] })).toEqual({ total: 4, attempted: 1, correct: 1, score: 25 })
    for (const bad of [null, undefined, 'A', ['A', 'B'], 42]) {
      expect(gradePractice(qs, bad)).toEqual({ total: 4, attempted: 0, correct: 0, score: 0 })
    }
  })
})

// The practice endpoints turn a URL segment into a file path; only a plain slug
// of an existing topic may ever resolve (practice-pages.md: edge cases).
describe('practice topicFile', () => {
  it('resolves an existing topic', () => {
    expect(topicFile('ambedkar', 'json')).toMatch(/content[\\/]practice[\\/]ambedkar\.json$/)
    expect(topicFile('ambedkar', 'pdf')).toMatch(/ambedkar\.pdf$/)
  })
  it('rejects unknown topics and anything that is not a plain slug', () => {
    for (const bad of ['nope', '../ambedkar', 'Ambedkar', 'ambedkar/', '', 'a--b', '-a', '..', undefined, 42, ['ambedkar']]) {
      expect(topicFile(bad, 'json')).toBeNull()
    }
  })
})
