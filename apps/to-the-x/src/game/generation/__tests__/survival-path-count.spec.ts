/** @vitest-environment node */
import {expect, it} from 'vitest'
import {survivalPathCount} from '../survival-path-count'

it('should choose one to three reproducible guaranteed routes and vary between seeds', () => {
  const counts = Array.from({length: 32}, (_, seed) => survivalPathCount(seed))
  expect(new Set(counts)).toEqual(new Set([1, 2, 3]))
  expect(counts).toEqual(Array.from({length: 32}, (_, seed) => survivalPathCount(seed)))
})
