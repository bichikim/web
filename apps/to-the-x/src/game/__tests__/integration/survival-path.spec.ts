/** @vitest-environment node */
import {totalPopulation} from '../../state'
import {describe, expect, it} from 'vitest'
import {systemDistance} from '../../generation/galaxy'
import {GALAXY_KINDS} from '../../types'
import {playSurvivalJourney} from '../fixtures/survival-journey'
import {createGame} from '../../create'
import {findSurvivalDestinations} from '../../generation/find-survival-destination'
import {survivalPathCount} from '../../generation/survival-path-count'
import {BALANCE} from '../../balance'

const scenarios = GALAXY_KINDS.flatMap((galaxy) =>
  [0, 17, 731, 4294967295].flatMap((seed) =>
    (['collapse', 'flare', 'war'] as const).map((cause) => ({cause, galaxy, seed})),
  ),
)

describe('new game survival paths', () => {
  it.each(scenarios)(
    'should sustain settlement for 100 turns through normal commands from $galaxy / $seed / $cause',
    (options) => {
      const initial = createGame(options)
      expect(
        initial.planets.find((planet) => planet.id === initial.origin.planet)?.habitat,
      ).toBeGreaterThanOrEqual(0.9)
      const count = survivalPathCount(options.seed)
      const targets = findSurvivalDestinations(initial, initial.origin.system, count)
      expect(targets.length).toBeGreaterThanOrEqual(1)
      expect(targets.length).toBeLessThanOrEqual(count)
      expect(new Set(targets.map((target) => target.system)).size).toBe(targets.length)
      expect(initial.planets.every((planet) => planet.system === initial.origin.system)).toBe(true)
      for (const destination of targets) {
        const {state, target} = playSurvivalJourney(options, destination)
        expect(systemDistance(initial, initial.origin.system, target.system)).toBeLessThanOrEqual(
          BALANCE.warpRange,
        )
        expect(state.phase).toBe('journey')
        expect(totalPopulation(state)).toBeGreaterThanOrEqual(60)
        expect(state.encountered).not.toContain(state.candidate)
      }
    },
    30000,
  )
})
