import type {Planet} from './types'

/** Records the researched effect on the colony so local forecasts use the same rules. */
export const applyColonyRecycling = <T extends Pick<Planet, 'colony' | 'upgrades'>>(planet: T): T =>
  planet.colony && !planet.upgrades.includes('recycling')
    ? {...planet, upgrades: [...planet.upgrades, 'recycling']}
    : planet
