import {
  type EncyclopediaLocation,
  parseEncyclopediaLocation,
} from './components/encyclopedia-location'
import {type ExperimentLocation, parseExperimentLocation} from './experiments/location'
export type AppPage =
  | {readonly kind: 'game'}
  | {readonly kind: 'encyclopedia'; readonly location: EncyclopediaLocation}
  | {readonly kind: 'experiments'; readonly location: ExperimentLocation}
export const parseAppPage = (hash: string): AppPage => {
  const experiment = parseExperimentLocation(hash)
  if (experiment !== null) {
    return {kind: 'experiments', location: experiment}
  }
  const encyclopedia = parseEncyclopediaLocation(hash)
  return encyclopedia === null ? {kind: 'game'} : {kind: 'encyclopedia', location: encyclopedia}
}
