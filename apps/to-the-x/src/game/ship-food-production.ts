import {shipProduction} from './ship-production'
import type {GameState} from './types'

/** Food produced by operating onboard farms before crew consumption. */
export const shipFoodProduction = (state: GameState): number =>
  shipProduction(state).flows.reduce((sum, flow) => sum + (flow.produced.food ?? 0), 0)
