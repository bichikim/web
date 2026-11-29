/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createGame} from '../../create'
import {generateSystem} from '../../generation/universe'
import {generateSystemStar} from '../../generation/system-star'
import {findSurvivalDestinations} from '../../generation/find-survival-destination'
import {decodeSave, encodeSave} from '../../save'
import {GALAXY_KINDS} from '../../types'

const choices = ['single', 'close-binary', 'triple'] as const
const cases = GALAXY_KINDS.flatMap((galaxy) =>
  choices.map((startSystem) => ({galaxy, startSystem})),
)

describe('new journey starting systems', () => {
  it.each(cases)(
    'should start in an unchanged $startSystem system in a $galaxy galaxy with a habitable home and a survival route',
    ({galaxy, startSystem}) => {
      const state = createGame({cause: 'flare', galaxy, seed: 731, startSystem})
      const home = state.planets.find((planet) => planet.id === state.origin.planet)!
      const [star] = state.stars
      const count = star.companions?.length ?? 0
      switch (startSystem) {
        case 'single':
          expect(count).toBe(0)
          break
        case 'triple':
          expect(count).toBe(2)
          expect(star.planetaryOrbit).toBe('circumtriple')
          expect(home.formation!.hostMass).toBe(
            star.mass + star.companions!.reduce((sum, body) => sum + body.mass, 0),
          )
          break
        case 'close-binary':
          expect(count).toBe(1)
          expect(home.formation!.hostMass).toBeGreaterThan(star.mass)
          break
      }
      expect(home.habitat).toBeGreaterThanOrEqual(0.9)
      expect(findSurvivalDestinations(state, state.origin.system, 1)).toHaveLength(1)
      const sampled = generateSystemStar(state.seed, state.origin.system)
      expect(star).toEqual({...sampled, formationSeed: star.formationSeed})
      const generated = generateSystem(state.seed, state.origin.system, star)
      expect(home.formation).toEqual(
        generated.planets.find((planet) => planet.id === home.id)!.formation,
      )
      expect(decodeSave(encodeSave(state))!.stars).toEqual(state.stars)
      expect(createGame({cause: 'flare', galaxy, seed: 731, startSystem}).origin).toEqual(
        state.origin,
      )
    },
    30000,
  )
  it('should keep unrestricted random selection identical to the existing default', () => {
    const options = {cause: 'flare' as const, galaxy: 'spiral' as const, seed: 731}
    expect(createGame({...options, startSystem: 'random'})).toEqual(createGame(options))
  })
})
