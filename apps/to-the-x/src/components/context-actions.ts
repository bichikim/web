import {availableActions} from '../game/available-actions'
import {currentSystem} from '../game/state'
import {facilityHost} from '../game/orbital-station'
import type {GameState} from '../game/types'
import type {ChartView} from '../rendering/chart'
import {COMMAND_NAMES, planetCommand, systemCommand} from './command'

export type ContextAction = keyof typeof COMMAND_NAMES
const scopedActions = (
  state: GameState,
  selection: string,
  view: ChartView,
): readonly ContextAction[] => {
  if (state.phase === 'lost') {
    return []
  }
  const actions = Object.keys(COMMAND_NAMES) as ContextAction[]
  const available = actions.filter(
    (action) =>
      state.mothership.kind === 'ready' ||
      ['mothership', 'facility', 'manage-facility', 'research', 'restore', 'station'].includes(
        action,
      ),
  )
  if (view === 'ship') {
    return available.filter(
      (action) => !planetCommand(action) && !systemCommand(action) && action !== 'mothership',
    )
  }
  const system = selection.replace(/^star:/u, '')
  if (view === 'galaxy' || selection.startsWith('star:')) {
    return system === currentSystem(state) ? [] : available.filter(systemCommand)
  }
  const planet = facilityHost(state, selection)
  if (planet === undefined) {
    return []
  }
  if (planet.system !== currentSystem(state)) {
    return selection === planet.id ? ['station'] : ['mothership']
  }
  return available.filter(
    (action) =>
      planetCommand(action) ||
      action === 'mothership' ||
      (selection !== planet.id && action === 'craft') ||
      (planet.id === state.origin.planet && action === 'research'),
  )
}

export const contextActions = (
  state: GameState,
  selection: string,
  view: ChartView,
): readonly ContextAction[] => {
  const allowed = new Set<string>(availableActions(state, view === 'ship' ? 'ship' : selection))
  return scopedActions(state, selection, view).filter((action) => allowed.has(action))
}
