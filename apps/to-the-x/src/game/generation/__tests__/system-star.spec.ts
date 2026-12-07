/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {generateSystemStar} from '../system-star'
import {generateStar} from '../star'
import {createRandom} from '../random'
import {createDisk} from '../protoplanetary-disk'
describe('generateSystemStar', () => {
  it.each(['s-0', 's-1', 's-8', 's-73', 's-fc'])(
    'should retain sampled stellar physics and only shared-centre systems without moving its stars: %s',
    (system) => {
      const sampled = generateStar(system, createRandom(731, system))
      const playable = generateSystemStar(731, system)
      expect({...playable, companions: undefined, planetaryOrbit: undefined}).toEqual({
        ...sampled,
        companions: undefined,
        planetaryOrbit: undefined,
      })
      expect(playable.companions!.length).toBeLessThanOrEqual(2)
      if (playable.companions!.length === 1) {
        expect(playable.companions![0]).toEqual(sampled.companions![0])
        expect(createDisk(731, playable).mass).toBe(playable.mass + playable.companions![0].mass)
      }
      expect(generateSystemStar(731, system)).toEqual(playable)
    },
  )
})
