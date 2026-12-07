import {z} from 'zod'
import {parseStoryOutput} from './parse-story-output'
import {requestProvider} from './request-provider'
import {outputProblem} from './output-problem'
import {narrationFields, narrationIssues} from './narration-fields'
import type {NarrationOptions, NarrationResult} from './types'

export const generateNarration = async <Output>(
  options: NarrationOptions<Output>,
): Promise<NarrationResult<Output>> => {
  const {provider, messages, signal, phase, schema, onDiagnostic} = options
  if (signal.aborted) {
    return {code: signal.reason?.name === 'TimeoutError' ? 'timeout' : 'cancelled', ok: false}
  }
  const response = await requestProvider(provider, messages, signal, {
    onDiagnostic,
    phase,
    schema: z.toJSONSchema(schema),
  })
  if (!response.ok) {
    return response
  }
  if (signal.aborted) {
    return {code: signal.reason?.name === 'TimeoutError' ? 'timeout' : 'cancelled', ok: false}
  }
  const parsed = parseStoryOutput({onDiagnostic, phase, schema, text: response.text})
  if (!parsed.ok) {
    return parsed
  }
  const issues = narrationIssues(narrationFields(parsed.data))
  return issues.length === 0
    ? parsed
    : outputProblem(
        {
          details: issues.map((issue) => `${issue.code}:${issue.path}`),
          phase,
          reason: 'narration',
        },
        onDiagnostic,
      )
}
