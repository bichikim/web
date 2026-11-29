import type {JourneyClock, JourneyDayMinutes} from './journey-time'
import type {Cause, Failure, GalaxyChoice, GameState, StartSystemChoice} from './types'

export const JOURNEY_PATH = '/api/game/journey'
export interface JourneyStart {
  readonly cause: Cause
  readonly dayMinutes?: JourneyDayMinutes
  readonly developmentSpeed?: boolean
  readonly galaxy: GalaxyChoice
  readonly seed: number
  readonly startSystem: StartSystemChoice
}

export interface JourneySnapshot {
  readonly revision: number
  readonly state: GameState
  readonly clock: JourneyClock
}
export interface JourneyReply {
  readonly snapshot: JourneySnapshot
  readonly token?: string
  readonly reason?: Failure
}
