import {type ExperimentId, EXPERIMENTS} from './catalog'
export type ExperimentLocation =
  | {readonly kind: 'index'}
  | {readonly kind: 'experiment'; readonly id: ExperimentId}
export const parseExperimentLocation = (hash: string): ExperimentLocation | null => {
  const [root, category, id, ...rest] = hash.split('?')[0].split('/')
  if (root !== '#' || category !== 'experiments') {
    return null
  }
  const experiment = rest.length === 0 ? EXPERIMENTS.find((entry) => entry.id === id) : undefined
  return experiment === undefined ? {kind: 'index'} : {id: experiment.id, kind: 'experiment'}
}
