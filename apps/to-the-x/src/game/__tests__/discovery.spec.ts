import {describe, expect, it} from 'vitest'
import {createGame} from '../create'
import {executeOrder, projectOrders, queueOrder} from '../orders'
import {advanceTurn} from '../turn'
import {createReadyGame} from './fixtures/departure'
import {copyGame} from '../state'
import {discoverSystem} from '../discovery'
import {createDisk} from '../generation/protoplanetary-disk'
import {galaxyCatalog} from '../generation/galaxy'
import {warpReach} from '../warp-reach'
import {nearbySystem} from './fixtures/nearby'
import {populatedSystem} from './fixtures/populated-system'

describe('system discovery', () => {
  it.each(['s-1', 's-8'])(
    'should keep the same supported star configuration from observation through planetary analysis: %s',
    (system) => {
      const state = copyGame(createGame({cause: 'flare', seed: 731}))
      discoverSystem(state, system, 1)
      const star = structuredClone(state.stars.find((body) => body.system === system)!)
      expect(star.companions!.length).toBeLessThanOrEqual(2)
      if (star.companions!.length > 0) {
        expect(createDisk(state.seed, star).mass).toBeGreaterThan(star.mass)
      }
      discoverSystem(state, system, 3)
      expect(state.stars.find((body) => body.system === system)).toEqual(star)
      expect(
        state.planets
          .filter((body) => body.system === system)
          .every((body) => body.host === undefined),
      ).toBe(true)
    },
  )

  it('should generate only the starting system until arrival or analysis', () => {
    const state = createGame({cause: 'flare', seed: 731})
    expect(state.stars.map((star) => star.system)).toEqual([state.origin.system])
    expect(state.planets.every((planet) => planet.system === state.origin.system)).toBe(true)
    const draft = copyGame(state)
    const target = populatedSystem(state)
    discoverSystem(draft, target, 3, true)
    expect(draft.planets.filter((planet) => planet.system === target).length).toBeGreaterThan(0)
    draft.planets.find((planet) => planet.system === target)!.deposits.food = 0
    const planets = structuredClone(draft.planets)
    discoverSystem(draft, target, 3, true)
    expect(draft.planets).toEqual(planets)
    expect(draft.discoveries.find((entry) => entry.system === target)).toMatchObject({
      level: 3,
      visited: true,
    })
  })

  it('should reveal the complete planetary overview with one operating observatory', () => {
    const ready = createReadyGame({cause: 'flare', seed: 17})
    const target = populatedSystem(ready)
    const state = {
      ...ready,
      discoveries: [],
      energy: 100,
      planets: ready.planets.filter((planet) => planet.system === 's-0'),
      stars: [],
    }
    const result = executeOrder(state, {target, type: 'analyze'})
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('Expected observation')
    }
    expect(result.state.energy).toBe(92)
    expect(
      result.state.planets.filter((planet) => planet.system === target).length,
    ).toBeGreaterThan(1)
    expect(result.state.discoveries.find((entry) => entry.system === target)).toMatchObject({
      level: 3,
    })
    expect(
      result.state.planets
        .filter((planet) => planet.system === target)
        .every((planet) => !planet.surveyed),
    ).toBe(true)
    expect(executeOrder(result.state, {target, type: 'analyze'})).toEqual({
      ok: false,
      reason: 'completed',
    })
  })

  it('should reject missing sensors, out of range targets and insufficient energy without generating them', () => {
    const state = createReadyGame({cause: 'flare', seed: 17})
    const target = nearbySystem(state)
    const unknown = {
      ...state,
      discoveries: state.discoveries.filter((entry) => entry.system === 's-0'),
      planets: state.planets.filter((planet) => planet.system === 's-0'),
      stars: state.stars.filter((star) => star.system === 's-0'),
    }
    expect(
      executeOrder(
        {...unknown, modules: {...unknown.modules, observatory: 0}},
        {target: target, type: 'analyze'},
      ),
    ).toEqual({ok: false, reason: 'unavailable'})
    expect(executeOrder(unknown, {target: 's-2', type: 'analyze'})).toEqual({
      ok: false,
      reason: 'out-of-range',
    })
    expect(executeOrder({...unknown, energy: 0}, {target: target, type: 'analyze'})).toEqual({
      ok: false,
      reason: 'no-energy',
    })
    expect(
      executeOrder({...unknown, damaged: ['observatory']}, {target: target, type: 'analyze'}),
    ).toEqual({ok: false, reason: 'unavailable'})
    expect(
      executeOrder({...unknown, disabled: ['observatory']}, {target: target, type: 'analyze'}),
    ).toEqual({ok: false, reason: 'unavailable'})
    expect(unknown.stars).toHaveLength(1)
  })

  it('should reserve the cost without disclosing results before the turn commits', () => {
    const ready = createReadyGame({cause: 'flare', seed: 17})
    const target = nearbySystem(ready)
    const state = {
      ...ready,
      discoveries: ready.discoveries.filter((entry) => entry.system === 's-0'),
      energy: 100,
      planets: ready.planets.filter((planet) => planet.system === 's-0'),
      stars: ready.stars.filter((star) => star.system === 's-0'),
    }
    const queued = queueOrder(state, {target: target, type: 'analyze'})
    expect(queued.ok).toBe(true)
    if (!queued.ok) {
      return
    }
    expect(queueOrder(queued.state, {target: target, type: 'analyze'})).toEqual({
      ok: false,
      reason: 'busy',
    })
    const preview = projectOrders(queued.state)
    expect(preview.energy).toBe(92)
    expect(preview.stars).toEqual(state.stars)
    expect(preview.discoveries).toEqual(state.discoveries)
    expect(advanceTurn(queued.state).stars.some((star) => star.system === target)).toBe(true)
  })

  it('should generate an unanalysed destination only on arrival and retain it across subsequent visits', () => {
    const ready = createReadyGame({cause: 'flare', seed: 17})
    const target = populatedSystem(ready)
    const warp = executeOrder({...ready, energy: 100}, {force: true, target, type: 'warp'})
    expect(warp.ok).toBe(true)
    if (!warp.ok || warp.state.location.kind !== 'warp') {
      return
    }
    expect(warp.state.stars.some((star) => star.system === target)).toBe(false)
    const transit = {...warp.state, location: {...warp.state.location, remaining: 1}}
    const arrived = advanceTurn(transit)
    expect(arrived.location).toMatchObject({kind: 'orbit', system: target})
    expect(arrived.planets.filter((planet) => planet.system === target).length).toBeGreaterThan(1)
  })
})
