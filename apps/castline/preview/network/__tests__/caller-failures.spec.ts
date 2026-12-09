import {describe, expect, it} from 'vitest'
import {CallerFailures} from '../caller-failures'

describe('CallerFailures', () => {
  it('should limit repeated failures for only their caller until the window expires', () => {
    const failures = new CallerFailures()
    for (const now of [0, 1, 2, 3, 4]) {
      failures.record('caller-one', now)
    }
    expect(failures.blocked('caller-one', 5)).toBe(false)

    failures.record('caller-one', 5)
    expect(failures.blocked('caller-one', 9_999)).toBe(true)
    expect(failures.blocked('caller-two', 9_999)).toBe(false)
    expect(failures.blocked('caller-one', 10_000)).toBe(false)

    failures.record('caller-one', 10_000)
    expect(failures.blocked('caller-one', 10_001)).toBe(false)
  })
})
