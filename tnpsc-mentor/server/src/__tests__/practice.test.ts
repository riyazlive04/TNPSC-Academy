import { describe, expect, it } from 'vitest'
import { topicFile } from '../routes/practice.js'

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
