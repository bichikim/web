import {mothershipId} from './mothership-fleet'
import type {GameState} from './types'

type HangarState = Pick<
  GameState,
  'construction' | 'constructionJobs' | 'crafts' | 'planets' | 'shipId'
>
const isCraft = (module: string) => module === 'scout' || module === 'miner'
export const craftUnderConstruction = (state: Pick<HangarState, 'construction'>): boolean =>
  state.construction !== null && isCraft(state.construction.module)

export const reservedHangarBerths = (state: HangarState): number =>
  state.crafts.filter((craft) => craft.status !== 'abandoned').length +
  Number(craftUnderConstruction(state)) +
  (state.constructionJobs?.filter((job) => isCraft(job.module)).length ?? 0) +
  state.planets.reduce(
    (reserved, planet) =>
      reserved +
      (planet.groundConstruction?.filter(
        (job) => job.kind === 'craft' && job.ship === mothershipId(state),
      ).length ?? 0),
    0,
  )
