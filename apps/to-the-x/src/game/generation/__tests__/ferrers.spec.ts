import {describe, expect, it} from 'vitest'
import {createRandom} from '../random'
import {sampleFerrers} from '../ferrers'

describe('sampleFerrers', () => {
  it('should fade inside the finite bar boundary and preserve the projected cumulative profile', () => {
    const random = createRandom(731, 'ferrers')
    const points = Array.from({length: 10000}, () => sampleFerrers(random, 0.15, 0.04, 2.5))
    const radii = points.map(({x, y}) => Math.hypot(x / 0.15, y / 0.04))
    expect(radii.every((radius) => radius < 1)).toBe(true)
    const inner = radii.filter((radius) => radius < 0.5).length / radii.length
    expect(Math.abs(inner - (1 - 0.75 ** 3.5))).toBeLessThan(0.02)
  })
})
