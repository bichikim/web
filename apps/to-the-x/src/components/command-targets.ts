import {mothershipId, mothershipName} from '../game/mothership-fleet'
import {systemCrafts} from '../game/system-crafts'
import {availableActions} from '../game/available-actions'
import {currentSystem} from '../game/state'
import {stationId, stationName} from '../game/orbital-station'
import type {GameState} from '../game/types'
import {type CommandOption, targetOptions} from './command'

const CACHE = new WeakMap<GameState, readonly CommandOption[]>()
export const commandTargets = (state: GameState): readonly CommandOption[] => {
  const cached = CACHE.get(state)
  if (cached !== undefined) {
    return cached
  }
  const system = currentSystem(state)
  const planets = state.planets
    .filter(
      (planet) =>
        (planet.system === system || planet.colony) &&
        availableActions(state, planet.id).length > 0,
    )
    .map((planet) => ({
      group: planet.belt === undefined ? '행성' : '소행성대',
      label: planet.name,
      value: planet.id,
    }))
  const stations = state.planets
    .filter(
      (planet) => planet.orbitalStation && availableActions(state, stationId(planet.id)).length > 0,
    )
    .map((planet) => ({
      group: '우주정거장',
      label: stationName(planet),
      value: stationId(planet.id),
    }))
  const crafts =
    system === null
      ? []
      : systemCrafts(state, system).map((craft) => ({
          group: '함선',
          label: craft.name,
          value: craft.id,
        }))
  const options = [
    ...planets,
    ...stations,
    ...crafts,
    ...(state.mothership.kind === 'ready'
      ? [
          {group: '모함', label: mothershipName(state), value: mothershipId(state)},
          ...targetOptions(state, 'warp').map((option) => ({...option, group: '항성'})),
        ]
      : []),
  ]
  CACHE.set(state, options)
  return options
}
