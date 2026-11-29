/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {createReadyGame} from './fixtures/departure'
import {resolveTurn} from '../resolve-turn'
import {decodeSave, encodeSave} from '../save'
import {currentSystem} from '../state'
import type {GameState} from '../types'
describe('empty-system arrival', () => {
  it('should complete a warp to a dark planetless system and preserve its stellar holding position on reload', () => {
    const ready = createReadyGame({cause: 'flare', seed: 731})
    const star = ready.stars.find((body) => body.system === 's-1')!
    const state: GameState = {
      ...ready,
      discoveries: ready.discoveries.filter((entry) => entry.system !== 's-1'),
      energy: 100,
      location: {from: 's-0', kind: 'warp', remaining: 1, surveyed: true, to: 's-1'},
      planets: ready.planets.filter((planet) => planet.system !== 's-1'),
      stars: ready.stars.map((body) =>
        body.system === star.system
          ? {
              ...star,
              companions: [],
              diskMass: 0,
              kind: 'black-hole',
              luminosity: 0,
              snowLine: 0,
              temperature: 0,
            }
          : body,
      ),
    }
    const arrived = resolveTurn(state).state
    expect(currentSystem(arrived)).toBe('s-1')
    expect(arrived.location).toEqual({kind: 'orbit', planet: 'star:s-1', system: 's-1'})
    expect(arrived.planets.some((planet) => planet.system === 's-1')).toBe(false)
    expect(decodeSave(encodeSave(arrived))).toEqual(arrived)
  })
})
