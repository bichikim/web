import {mothershipId, mothershipName, objectMothership} from '../game/mothership-fleet'
import {FACILITIES, MODULES} from '../game/catalog'
import {galaxyCatalog} from '../game/generation/galaxy'
import type {GameState, ModuleId, MothershipState} from '../game/types'
import type {CommandOption} from './command'
import {stellarSystemId} from '../game/stellar-objects'
import {facilityHost, siteBuildings, stationName} from '../game/orbital-station'

export interface CommandPart extends CommandOption {
  readonly key: 'building' | 'module'
}

export interface CommandTargetSelection extends CommandOption {
  readonly part?: CommandPart
}

const shipSelection = (ship: MothershipState, part?: string): CommandTargetSelection => {
  const module = part as ModuleId | undefined
  return {
    group: '모함',
    label: mothershipName(ship),
    part:
      module !== undefined && ship.modules[module] > 0
        ? {key: 'module', label: MODULES[module].name, value: module}
        : undefined,
    value: mothershipId(ship),
  }
}

export const commandSelection = (
  state: GameState,
  selection: string,
  part?: string,
): CommandTargetSelection | undefined => {
  if (selection === 'ship' || selection in MODULES) {
    return state.mothership.kind === 'ready' ? shipSelection(state, part ?? selection) : undefined
  }
  const owner = objectMothership(state, selection)
  if (owner?.shipId === selection) {
    return shipSelection(owner, part)
  }
  const craft = owner?.crafts.find((entry) => entry.id === selection)
  if (craft !== undefined) {
    return {group: '함선', label: craft.name, value: craft.id}
  }
  const planet = facilityHost(state, selection)
  if (planet !== undefined) {
    const station = planet.id !== selection
    const building = siteBuildings(planet, selection).find(({id}) => id === part)
    return {
      group: station ? '우주정거장' : undefined,
      label: station ? stationName(planet) : planet.name,
      part:
        building === undefined
          ? undefined
          : {
              key: 'building',
              label: `${FACILITIES[building.kind].name} ${building.id.split(':').at(-1)}`,
              value: building.id,
            },
      value: selection,
    }
  }
  const system = galaxyCatalog(state).byId.get(stellarSystemId(selection))
  return system === undefined ? undefined : {label: system.name, value: system.id}
}
