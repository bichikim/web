import type {ProviderProblem, StoryDiagnostic, StoryDiagnostics} from './types'

export const outputProblem = (
  diagnostic: StoryDiagnostic,
  onDiagnostic?: StoryDiagnostics,
): ProviderProblem => {
  onDiagnostic?.(diagnostic)
  return {code: 'output', ok: false}
}
