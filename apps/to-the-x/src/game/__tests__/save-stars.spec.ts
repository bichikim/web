/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {generateSystemStar} from '../generation/system-star'
import {savedStar} from '../save-stars'
import {createRandom} from '../generation/random'
import {generateStar} from '../generation/star'
const triple = Array.from({length: 256}, (_, index) =>
  generateSystemStar(731, `s-${index.toString(36)}`),
).find((star) => star.planetaryOrbit === 'circumtriple')!
describe('savedStar', () => {
  it('should preserve the shared triple architecture and all physical data', () => {
    expect(triple).toBeDefined()
    expect(savedStar.parse(JSON.parse(JSON.stringify(triple)))).toEqual(triple)
  })
  it('should reject an unstable triple or a shared triple marker with a missing star', () => {
    const [inner, outer] = triple.companions!
    expect(savedStar.safeParse({...triple, companions: [inner]}).success).toBe(false)
    expect(
      savedStar.safeParse({...triple, companions: [inner, {...outer, orbit: inner.orbit}]}).success,
    ).toBe(false)
  })
  it('should preserve legacy companions without inferring a new shared planetary architecture', () => {
    const star = generateStar('s-1', createRandom(731, 's-1'))
    expect(savedStar.parse(star)).toEqual(star)
    expect(savedStar.parse(star)).not.toHaveProperty('planetaryOrbit')
  })
})
