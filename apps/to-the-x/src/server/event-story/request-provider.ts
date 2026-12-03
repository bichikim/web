// oxlint-disable eslint-js/camelcase -- Provider completion metadata uses wire field names.
import {providerRequest} from './provider-request'
import {providerText} from './provider-text'
import {z} from 'zod'
import {outputProblem} from './output-problem'
import type {ProviderResult, StoryFormat, StoryMessage, StoryPhase, StoryProvider} from './types'
const completionSchema = z.object({
  done_reason: z.enum(['stop', 'length']).optional(),
  incomplete_details: z
    .object({reason: z.enum(['max_output_tokens', 'content_filter'])})
    .nullable()
    .optional(),
  status: z.enum(['completed', 'incomplete', 'failed']).optional(),
})
export const requestProvider = async (
  provider: StoryProvider,
  messages: readonly StoryMessage[],
  signal: AbortSignal,
  phase: StoryPhase | StoryFormat = 'situation',
): Promise<ProviderResult> => {
  const format = typeof phase === 'string' ? {phase} : phase
  const {onDiagnostic} = format
  const request = providerRequest(provider, messages, format.phase, format.schema)
  try {
    const response = await fetch(request.url, {
      body: JSON.stringify(request.body),
      headers: request.headers,
      method: 'POST',
      redirect: 'error',
      signal,
    })
    if (!response.ok) {
      onDiagnostic?.({
        details: [`status:${response.status}`],
        phase: format.phase,
        reason: 'provider-http',
      })
      await response.body?.cancel()
      return {code: 'provider', ok: false}
    }
    const data: unknown = await response.json()
    const result = providerText(provider.kind, data)
    if (!result.ok) {
      const completion = completionSchema.safeParse(data)
      const details = completion.success
        ? [
            completion.data.status,
            completion.data.done_reason,
            completion.data.incomplete_details?.reason,
          ].filter((value) => value !== undefined)
        : []
      return outputProblem({details, phase: format.phase, reason: 'provider-output'}, onDiagnostic)
    }
    return result
  } catch {
    if (signal.aborted) {
      return {code: signal.reason?.name === 'TimeoutError' ? 'timeout' : 'cancelled', ok: false}
    }
    onDiagnostic?.({phase: format.phase, reason: 'provider-transport'})
    return {code: 'provider', ok: false}
  }
}
