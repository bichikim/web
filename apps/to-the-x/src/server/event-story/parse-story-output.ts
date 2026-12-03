import type {z} from 'zod'
import {outputProblem} from './output-problem'
import type {ProviderProblem, StoryDiagnostics, StoryPhase} from './types'

interface ParseStoryOutputOptions<Output> {
  readonly text: string
  readonly schema: z.ZodType<Output>
  readonly phase: StoryPhase
  readonly onDiagnostic?: StoryDiagnostics
}
interface ParsedOutput<Output> {
  readonly ok: true
  readonly data: Output
}
export const parseStoryOutput = <Output>(
  options: ParseStoryOutputOptions<Output>,
): ParsedOutput<Output> | ProviderProblem => {
  let value: unknown
  try {
    value = JSON.parse(options.text)
  } catch {
    return outputProblem({phase: options.phase, reason: 'json'}, options.onDiagnostic)
  }
  const parsed = options.schema.safeParse(value)
  return parsed.success
    ? {data: parsed.data, ok: true}
    : outputProblem(
        {
          details: parsed.error.issues.map((issue) => `${issue.path.join('.')}:${issue.code}`),
          phase: options.phase,
          reason: 'schema',
        },
        options.onDiagnostic,
      )
}
