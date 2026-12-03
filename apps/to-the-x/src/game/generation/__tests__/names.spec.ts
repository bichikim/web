import {describe, expect, it} from 'vitest'
import {createNameGenerator} from '../names'

describe('createNameGenerator', () => {
  it('should produce distinct pronounceable names without numeric suffixes across a full galaxy', () => {
    const name = createNameGenerator(731, 'stars')
    const names = Array.from({length: 65536}, (_, index) => name(index))
    expect(new Set(names).size).toBe(names.length)
    expect(names.every((value) => /^[가-힣]{3}$/u.test(value))).toBe(true)
  })
  it('should reproduce names independently of order and separate seeds and naming domains', () => {
    const star = createNameGenerator(731, 'stars')
    expect(star(4092)).toBe(createNameGenerator(731, 'stars')(4092))
    expect(star(0)).not.toBe(createNameGenerator(732, 'stars')(0))
    const planets = createNameGenerator(731, 'planets:s-0')
    expect(planets(0)).not.toBe(star(0))
    expect(planets(0)).not.toBe(createNameGenerator(731, 'planets:s-1')(0))
  })
})
