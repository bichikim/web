import {describe, expect, it} from 'vitest'
import {createGame} from '../../../game/create'
import {mothershipId} from '../../../game/mothership-fleet'
import {buildCommand, commandFields, INITIAL_COMMAND, targetOptions} from '../../command'
import {executeOrder} from '../../../game/orders'
import {copyGame} from '../../../game/state'
import {warpReach} from '../../../game/warp-reach'
import {createReadyGame} from '../../../game/__tests__/fixtures/departure'
import {createSettlement} from '../../../game/__tests__/fixtures/settlement'
import {FACILITIES} from '../../../game/catalog'
import {MOTHERSHIP_BUILD} from '../../../game/departure'
import {commandTargets} from '../../command-targets'
const initial = createGame({cause: 'flare', seed: 731})
const ready = createReadyGame({cause: 'flare', seed: 731})

describe('command destinations', () => {
  it('should offer remote settled planets as targets for station construction', () => {
    const state = copyGame(createSettlement(200))
    const base = state.planets.find(({id}) => id === 'talassa')!
    base.population = 40
    base.warehouse = {...base.warehouse, ...FACILITIES.shipyard.cost}
    state.location = {kind: 'orbit', planet: state.origin.planet, system: state.origin.system}
    expect(targetOptions(state, 'station')).toEqual([{label: base.name, value: base.id}])
    expect(commandTargets(state).some(({value}) => value === base.id)).toBe(true)
    expect(targetOptions(state, 'facility').some(({value}) => value === base.id)).toBe(false)
  })
  it('should remove an already reserved analysis from targets and selected-star actions', () => {
    const [target] = targetOptions(ready, 'analyze')
    const state = {...ready, orders: [{target: target.value, type: 'analyze' as const}]}
    expect(targetOptions(state, 'analyze').some((option) => option.value === target.value)).toBe(
      false,
    )
  })
  it('should hide unusable planets and all commands when none of their targets remain usable', () => {
    const home = initial.planets.find((planet) => planet.id === initial.origin.planet)!
    expect(targetOptions(initial, 'manage-facility')).toEqual([
      {label: home.name, value: home.id},
      {label: `${home.name} · 우주정거장`, value: `station:${home.id}`},
    ])
    expect(targetOptions(initial, 'move')).toEqual([])
    const state = {
      ...initial,
      planets: initial.planets.map((planet) => ({...planet, buildings: []})),
    }
    expect(targetOptions(state, 'manage-facility')).toEqual([])
    expect(
      commandFields(state, INITIAL_COMMAND)[0].options.map((entry) => entry.value),
    ).not.toContain('manage-facility')
  })
  it('should offer only executable facility changes rather than completed or unaffordable changes', () => {
    const state = copyGame(initial)
    state.energy = 0
    const home = state.planets[0]
    const farm = home.buildings.find((building) => building.kind === 'farm')!
    farm.level = 3
    const fields = commandFields(state, {
      ...INITIAL_COMMAND,
      action: 'manage-facility',
      building: farm.id,
      target: home.id,
    })
    expect(
      fields.find((field) => field.key === 'change')?.options.map((entry) => entry.value),
    ).toEqual(['disable'])
  })
  it('should filter resource choices at their smallest usable quantity instead of the stale default amount', () => {
    const state = copyGame(ready)
    const home = state.planets.find((planet) => planet.id === state.origin.planet)!
    home.warehouse = {alloy: 0, consumables: 0, 'energy-source': 0, food: 0, metal: 3, rare: 0}
    const fields = commandFields(state, {
      ...INITIAL_COMMAND,
      action: 'transfer',
      amount: '20',
      direction: 'to-ship',
      target: home.id,
    })
    expect(
      fields.find((field) => field.key === 'transferResource')?.options.map((entry) => entry.value),
    ).toEqual(['metal', 'population'])
  })
  it('should keep a separate shipyard available while module construction is active', () => {
    const state = {
      ...ready,
      construction: {module: 'battery' as const, progress: 0, required: 10},
      research: {...ready.research, completed: ['navigation' as const]},
    }
    expect(
      commandFields(state, {...INITIAL_COMMAND, action: 'module'}).find(
        (field) => field.key === 'module',
      )?.options,
    ).toEqual([])
    expect(
      commandFields(state, {...INITIAL_COMMAND, action: 'research'})
        .find((field) => field.key === 'research')
        ?.options.map((entry) => entry.value),
    ).not.toContain('navigation')
    expect(commandFields(state, INITIAL_COMMAND)[0].options.map((entry) => entry.value)).toContain(
      'craft',
    )
  })
  it('should offer craft building only at a yard with a free hangar berth', () => {
    const both = {...ready, modules: {...ready.modules, shipyard: 1}}
    expect(targetOptions(both, 'craft').map(({value}) => value)).toEqual([
      `station:${both.origin.planet}`,
      mothershipId(both),
    ])
    expect(targetOptions({...both, modules: {...both.modules, hangar: 0}}, 'craft')).toEqual([])
    expect(
      targetOptions({...both, modules: {...both.modules, shipyard: 0}}, 'craft').map(
        ({value}) => value,
      ),
    ).toEqual([`station:${both.origin.planet}`])
  })
  it('should offer the next level for each installed production module', () => {
    const state = {
      ...ready,
      modules: {...ready.modules, shipyard: 2},
      productionLevels: {shipyard: [1, 3]},
    }
    const values = {...INITIAL_COMMAND, action: 'module' as const, module: 'shipyard:0' as const}
    const options = commandFields(state, values).find(({key}) => key === 'module')?.options
    expect(options).toContainEqual({label: '함선 생산 시설 1 · Lv1 → Lv2', value: 'shipyard:0'})
    expect(options?.some(({value}) => value === 'shipyard:1')).toBe(false)
    expect(buildCommand(state, values, false, true)).toEqual({
      module: 'shipyard',
      slot: 0,
      type: 'module',
    })
  })
  it('should offer only docked mission-capable craft and jobs compatible with the chosen craft', () => {
    const state = copyGame(ready)
    const miner = state.crafts.find((craft) => craft.role === 'miner')!
    const scout = state.crafts.find((craft) => craft.role === 'scout')!
    const fields = commandFields(state, {
      ...INITIAL_COMMAND,
      action: 'send',
      craft: miner.id,
      job: 'survey',
      target: state.origin.planet,
    })
    expect(
      fields.find((field) => field.key === 'job')?.options.map((entry) => entry.value),
    ).not.toContain('survey')
    expect(fields.find(({key}) => key === 'craft')?.options.map(({value}) => value)).toEqual([
      scout.id,
      miner.id,
      'all',
    ])
    scout.status = 'working'
    const next = commandFields(
      {...state},
      {...INITIAL_COMMAND, action: 'send', target: state.origin.planet},
    )
    expect(
      next.find((field) => field.key === 'craft')?.options.map((entry) => entry.value),
    ).not.toContain(scout.id)
  })
  it('should compose module removal from installed modules that can actually be removed', () => {
    const state = {...ready, population: 100}
    const values = {
      ...INITIAL_COMMAND,
      action: 'dismantle-module' as const,
      module: 'academy' as const,
      target: 'ship',
    }
    const options = commandFields(state, values).find((field) => field.key === 'module')!.options
    expect(options.some((entry) => entry.value === 'academy')).toBe(true)
    expect(
      options.some(
        (entry) =>
          entry.value === 'hangar' || entry.value === 'habitat' || entry.value === 'cloning',
      ),
    ).toBe(false)
    expect(buildCommand(state, values, false, true)).toEqual({
      module: 'academy',
      type: 'dismantle-module',
    })
  })
  it('should offer the exact settlement minimum when fewer than thirty colonists can leave the ship', () => {
    const state = {
      ...ready,
      location: {kind: 'orbit' as const, planet: 'talassa', system: 's-1' as const},
      planets: ready.planets.map((planet) =>
        planet.id === 'talassa' ? {...planet, surveyed: true} : planet,
      ),
      population: 57,
      professions: {...ready.professions, researcher: 2},
    }
    const values = {...INITIAL_COMMAND, action: 'settle' as const, amount: '27', target: 'talassa'}
    expect(commandFields(state, values).find((field) => field.key === 'amount')?.number).toEqual({
      max: 28,
      min: 26,
      step: 1,
    })
    expect(targetOptions(state, 'settle')).toEqual([
      {label: state.planets.find((planet) => planet.id === 'talassa')!.name, value: 'talassa'},
    ])
  })
  it('should exclude unavailable mothership targets and commands instead of suggesting another action', () => {
    const started = executeOrder(initial, {type: 'mothership'})
    if (!started.ok) {
      throw new Error(started.reason)
    }
    const unavailable = [
      started.state,
      {...initial, planets: initial.planets.map((planet) => ({...planet, buildings: []}))},
      {
        ...initial,
        planets: initial.planets.map((planet) => ({
          ...planet,
          warehouse: {...planet.warehouse, alloy: 0},
        })),
      },
    ]
    for (const state of unavailable) {
      expect(targetOptions(state, 'mothership')).toEqual([])
      expect(
        commandFields(state, INITIAL_COMMAND)[0].options.some(
          (option) => option.value === 'mothership',
        ),
      ).toBe(false)
    }
    expect(targetOptions(initial, 'mothership')).toEqual([
      {label: `${initial.planets[0].name} · 우주정거장`, value: `station:${initial.origin.planet}`},
    ])
  })
  it('should offer a remote working yard for mothership construction', () => {
    const [home, ...others] = ready.planets
    const state = {
      ...ready,
      location: {kind: 'orbit' as const, planet: 'talassa', system: 's-1' as const},
      planets: [{...home, warehouse: {...home.warehouse, ...MOTHERSHIP_BUILD.cost}}, ...others],
    }
    const station = `station:${state.origin.planet}`
    expect(targetOptions(state, 'mothership').map(({value}) => value)).toContain(station)
    expect(commandTargets(state).some(({value}) => value === station)).toBe(true)
    expect(targetOptions(state, 'craft').some(({value}) => value === station)).toBe(false)
  })
  it('should offer only planets where a facility can actually be built', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const home = state.planets.find((planet) => planet.id === state.origin.planet)!
    expect(targetOptions(state, 'facility')).toEqual([
      {label: home.name, value: home.id},
      {label: `${home.name} · 우주정거장`, value: `station:${home.id}`},
    ])
    const empty = {
      ...state,
      planets: state.planets.map((planet) => ({
        ...planet,
        buildings: [],
      })),
    }
    expect(targetOptions(empty, 'facility')).toEqual([])
    expect(targetOptions(empty, 'mothership')).toEqual([])
    expect(targetOptions(state, 'move')).toEqual([])
    expect(targetOptions({...state, energy: 0}, 'facility')).toEqual([])
  })

  it('should filter star commands by equipment, range and completed work without discovering them', () => {
    const state = {...ready, energy: 100}
    for (const action of ['route', 'warp', 'analyze'] as const) {
      const options = targetOptions(state, action)
      expect(options.length).toBeGreaterThan(0)
      expect(options.some((option) => option.value === state.origin.system)).toBe(false)
      expect(targetOptions(initial, action)).toEqual([])
      if (action === 'warp') {
        expect(options.every((option) => warpReach(state, option.value).reachable)).toBe(true)
      }
    }
    expect(state.stars).toHaveLength(4)
    expect(state.discoveries).toHaveLength(4)
  })

  it('should preserve a distant chosen destination in the warp command', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const target = targetOptions({...ready, energy: 100}, 'warp').at(-1)!
    expect(
      buildCommand(state, {...INITIAL_COMMAND, action: 'warp', target: target.value}, true, true),
    ).toEqual({force: true, target: target.value, type: 'warp'})
  })
})
