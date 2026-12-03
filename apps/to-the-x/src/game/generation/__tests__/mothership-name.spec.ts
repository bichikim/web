import {describe, expect, it} from 'vitest'
import {generateMothershipName} from '../mothership-name'
describe('generateMothershipName', () => {
  it('should give each constructed ship a distinct name that is stable for the seed', () => {
    const names = [1, 2, 3, 4].map((sequence) => generateMothershipName(731, sequence))
    expect(new Set(names).size).toBe(4)
    expect(generateMothershipName(731, 1)).toBe(names[0])
    expect(generateMothershipName(732, 1)).not.toBe(names[0])
    expect(names.every((name) => !name.includes('아크'))).toBe(true)
  })
})
