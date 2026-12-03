import type {FleetMothership, GameState, MothershipState} from './types'
export const PRIMARY_MOTHERSHIP = 'mothership'
export const MOTHERSHIP_FIELDS = [
  'armor',
  'birthPolicy',
  'cargo',
  'children',
  'construction',
  'constructionJobs',
  'crafts',
  'damaged',
  'disabled',
  'energy',
  'event',
  'garden',
  'generated',
  'growth',
  'hull',
  'lifeSupported',
  'location',
  'modules',
  'mothership',
  'paused',
  'pausedTasks',
  'population',
  'productionLevels',
  'priority',
  'professions',
  'recoveryProgress',
  'routeTask',
  'sections',
  'shields',
  'shortage',
  'sources',
  'statusEffects',
  'training',
  'upgrades',
  'upkeep',
] as const satisfies readonly (keyof MothershipState)[]
export const mothershipId = (state: Pick<MothershipState, 'shipId'>) =>
  state.shipId ?? PRIMARY_MOTHERSHIP
export const mothershipName = (state: MothershipState) => state.shipName ?? '모함 아크'
export const captureMothership = (state: MothershipState): FleetMothership => ({
  armor: state.armor,
  birthPolicy: state.birthPolicy,
  cargo: state.cargo,
  children: state.children,
  construction: state.construction,
  constructionJobs: state.constructionJobs,
  crafts: state.crafts,
  damaged: state.damaged,
  disabled: state.disabled,
  energy: state.energy,
  event: state.event,
  garden: state.garden,
  generated: state.generated,
  growth: state.growth,
  hull: state.hull,
  lifeSupported: state.lifeSupported,
  location: state.location,
  modules: state.modules,
  mothership: state.mothership,
  paused: state.paused,
  pausedTasks: state.pausedTasks,
  population: state.population,
  priority: state.priority,
  productionLevels: state.productionLevels,
  professions: state.professions,
  recoveryProgress: state.recoveryProgress,
  routeTask: state.routeTask,
  sections: state.sections,
  shields: state.shields,
  shipId: mothershipId(state),
  shipName: mothershipName(state),
  shortage: state.shortage,
  sources: state.sources,
  statusEffects: state.statusEffects,
  training: state.training,
  upgrades: state.upgrades,
  upkeep: state.upkeep,
})
export const mothershipFleet = (state: GameState): readonly FleetMothership[] => [
  captureMothership(state),
  ...(state.fleet ?? []),
]
export const selectMothership = (state: GameState, id: string): GameState | null => {
  if (id === mothershipId(state)) {
    return state
  }
  const selected = state.fleet?.find((ship) => ship.shipId === id)
  if (selected === undefined) {
    return null
  }
  const previous = captureMothership(state)
  return {
    ...state,
    ...selected,
    fleet: [...state.fleet!.filter((ship) => ship.shipId !== id), previous].toSorted(
      (left, right) => left.shipId.localeCompare(right.shipId, undefined, {numeric: true}),
    ),
  }
}

export const objectMothership = (state: GameState, id: string): FleetMothership | undefined =>
  mothershipFleet(state).find(
    (ship) => ship.shipId === id || ship.crafts.some((craft) => craft.id === id),
  )

export const selectSurvivingMothership = (state: GameState, id: string): GameState => {
  const original = selectMothership(state, id)!
  const replacement =
    original.hull <= 0
      ? mothershipFleet(original).find((ship) => ship.mothership.kind === 'ready' && ship.hull > 0)
      : undefined
  return replacement === undefined ? original : selectMothership(original, replacement.shipId)!
}
