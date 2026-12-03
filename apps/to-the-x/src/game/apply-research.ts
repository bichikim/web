import type {GameState, ResearchId} from './types'

export const completedUpgrades = (
  upgrades: readonly ResearchId[],
  completed: readonly ResearchId[],
): readonly ResearchId[] => {
  const missing = completed.filter((id) => !upgrades.includes(id))
  return missing.length === 0 ? upgrades : [...upgrades, ...missing]
}

/** Keep local production and navigation calculations in sync with the player's research. */
export const applyResearch = (state: GameState): GameState => {
  const {completed} = state.research
  if (completed.length === 0) {
    return state
  }
  const apply = <Site extends {readonly upgrades: readonly ResearchId[]}>(site: Site): Site => {
    const upgrades = completedUpgrades(site.upgrades, completed)
    return upgrades === site.upgrades ? site : {...site, upgrades}
  }
  const primary = apply(state)
  const planets = state.planets.map((planet) => (planet.colony ? apply(planet) : planet))
  const fleet = state.fleet?.map(apply)
  return primary !== state ||
    planets.some((planet, index) => planet !== state.planets[index]) ||
    fleet?.some((ship, index) => ship !== state.fleet?.[index])
    ? {...primary, fleet, planets}
    : state
}
