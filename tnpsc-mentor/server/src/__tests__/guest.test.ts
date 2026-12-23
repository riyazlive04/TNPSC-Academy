import { describe, expect, it } from 'vitest'
import { gradeGuest, issueAttempt, readAttempt, sample } from '../routes/guest.js'

// guest-practice.md acceptance criteria are in the test names (G2, G4).
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

describe('guest attempt token', () => {
  const ids = [ID(1), ID(2), ID(3)]
  it('round-trips the drawn ids', () => {
    expect(readAttempt(issueAttempt(ids))).toEqual(ids)
  })
  it('G4: a tampered token is rejected', () => {
    const t = issueAttempt(ids)
    const [p, exp, sig] = t.split('.')
    const swapped = Buffer.from([ID(1), ID(9)].join(',')).toString('base64url')
    for (const bad of [`${swapped}.${exp}.${sig}`, `${p}.${Number(exp) + 1}.${sig}`, `${p}.${exp}.x${sig.slice(1)}`, `${p}.${exp}`, '', null, 42, {}]) {
      expect(readAttempt(bad)).toBeNull()
    }
  })
  it('G4: an expired token says expired, not invalid', () => {
    const t = issueAttempt(ids, Date.now() - 4 * 60 * 60 * 1000)
    expect(readAttempt(t)).toBe('expired')
  })
})

describe('guest sample', () => {
  it('picks n distinct items from the pool without changing it', () => {
    const pool = Array.from({ length: 50 }, (_, i) => i)
    const got = sample(pool, 20)
    expect(got).toHaveLength(20)
    expect(new Set(got).size).toBe(20)
    expect(got.every((x) => pool.includes(x))).toBe(true)
    expect(pool).toEqual(Array.from({ length: 50 }, (_, i) => i))
  })
  it('serves what exists when the pool is smaller than n, never pads', () => {
    expect(sample([1, 2, 3], 20).sort()).toEqual([1, 2, 3])
    expect(sample([], 20)).toEqual([])
  })
})

describe('guest gradeGuest', () => {
  const keys = [
    { id: ID(1), correct_answer: 'A' },
    { id: ID(2), correct_answer: 'b ' },
    { id: ID(3), correct_answer: 'C' },
    { id: ID(4), correct_answer: 'E' },
  ]
  it('G2: scores against the bank key, not the browser', () => {
    expect(gradeGuest(keys, { [ID(1)]: 'A', [ID(2)]: 'B', [ID(3)]: 'D' })).toEqual({ total: 4, attempted: 3, correct: 2, score: 50 })
    expect(gradeGuest(keys, { [ID(4)]: 'E' })).toMatchObject({ attempted: 1, correct: 1 })
  })
  it('ignores answers to questions not in the test and anything not A-E', () => {
    expect(gradeGuest(keys, { [ID(9)]: 'A', [ID(1)]: 'a', [ID(2)]: 'F', [ID(3)]: ['C'] })).toEqual({ total: 4, attempted: 0, correct: 0, score: 0 })
    for (const bad of [null, undefined, 'A', [ID(1)], 7]) {
      expect(gradeGuest(keys, bad)).toEqual({ total: 4, attempted: 0, correct: 0, score: 0 })
    }
  })
})
