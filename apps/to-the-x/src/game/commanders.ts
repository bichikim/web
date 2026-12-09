import {createNameGenerator} from './generation/names'
import {mothershipFleet, mothershipId} from './mothership-fleet'
import type {GameState} from './types'

export const COMMANDER_ROLES = ['chief', 'science', 'navigation', 'economy'] as const
export type CommanderRole = (typeof COMMANDER_ROLES)[number]
export const COMMANDER_ROLES_INFO = {
  chief: {effect: '건설 작업량 +10%', name: '총지휘관'},
  economy: {effect: '소모품 생산 +10%', name: '경제'},
  navigation: {effect: '항로 조사 +10%', name: '항해'},
  science: {effect: '연구 생산 +10%', name: '과학'},
} as const

export interface Commander {
  readonly name: string
  readonly role: CommanderRole
  readonly site: string | null
}
export type CommanderOrder =
  | {readonly kind: 'recruit'; readonly role: CommanderRole}
  | {readonly kind: 'assign'; readonly role: CommanderRole; readonly site: string | null}

const commanderName = (seed: number, role: CommanderRole) =>
  createNameGenerator(seed, 'commanders')(COMMANDER_ROLES.indexOf(role))
export const initialCommanders = (seed: number, home: string): readonly Commander[] => [
  {name: commanderName(seed, 'chief'), role: 'chief', site: home},
]

export const commanderSites = (state: GameState) => [
  ...state.planets.filter((planet) => planet.colony).map(({id, name}) => ({id, name})),
  ...mothershipFleet(state)
    .filter((ship) => ship.hull > 0 && ship.mothership.kind === 'ready')
    .map((ship) => ({id: mothershipId(ship), name: ship.shipName})),
]

const commanderRoster = (state: GameState): readonly Commander[] =>
  state.commanders ?? initialCommanders(state.seed, state.origin.planet)

export const reconcileCommanders = (state: GameState): GameState => {
  const sites = new Set(commanderSites(state).map(({id}) => id))
  const roster = commanderRoster(state)
  const remaining = roster.filter(({site}) => site === null || sites.has(site))
  return state.commanders === roster && remaining.length === roster.length
    ? state
    : {...state, commanders: remaining}
}

export const updateCommanders = (state: GameState, order: CommanderOrder): GameState => {
  if (state.phase === 'lost') {
    return state
  }
  const roster = commanderRoster(state)
  const existing = roster.find(({role}) => role === order.role)
  if (order.kind === 'recruit') {
    return existing === undefined
      ? {
          ...state,
          commanders: [
            ...roster,
            {name: commanderName(state.seed, order.role), role: order.role, site: null},
          ],
        }
      : state
  }
  if (
    existing === undefined ||
    existing.site === order.site ||
    (order.site !== null && !commanderSites(state).some(({id}) => id === order.site))
  ) {
    return state
  }
  return {
    ...state,
    commanders: roster.map((entry) => (entry === existing ? {...entry, site: order.site} : entry)),
  }
}

const COMMANDER_BONUS = 1.1
export const commanderMultiplier = (
  state: GameState,
  role: CommanderRole,
  ...sites: readonly string[]
): number =>
  state.commanders?.some(
    (commander) =>
      commander.role === role && commander.site !== null && sites.includes(commander.site),
  )
    ? COMMANDER_BONUS
    : 1
