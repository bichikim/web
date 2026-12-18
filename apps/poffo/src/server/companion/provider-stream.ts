// oxlint-disable eslint-js/camelcase -- Provider response fields.
import {z} from 'zod'
import type {ModelProvider} from '../../companion/model-settings.js'

const MAXIMUM_WIRE_BYTES = 1_048_576
const separator = /\r?\n\r?\n/u

async function* eventData(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let remaining = ''
  let bytes = 0
  const abort = () => {
    reader.cancel().catch(() => undefined)
  }
  signal.addEventListener('abort', abort, {once: true})
  try {
    while (!signal.aborted) {
      // oxlint-disable-next-line no-await-in-loop -- Stream reads advance a single ordered reader.
      const {done, value} = await reader.read()
      if (done) {
        return
      }
      bytes += value.byteLength
      if (bytes > MAXIMUM_WIRE_BYTES) {
        return
      }
      const frames = (remaining + decoder.decode(value, {stream: true})).split(separator)
      remaining = frames.pop() ?? ''
      for (const frame of frames) {
        signal.throwIfAborted()
        const data = frame
          .split(/\r?\n/u)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice('data:'.length).replace(/^ /u, ''))
          .join('\n')
        if (data !== '') {
          yield data
        }
      }
    }
  } finally {
    signal.removeEventListener('abort', abort)
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

const openAiEvent = z.object({
  delta: z.string().optional(),
  response: z.unknown().optional(),
  type: z.string(),
})
const routerEvent = z.object({
  choices: z
    .array(
      z.object({
        delta: z.object({content: z.string().nullish(), refusal: z.string().nullish()}).optional(),
        finish_reason: z.string().nullish(),
      }),
    )
    .optional(),
  error: z.unknown().optional(),
  model: z.string().optional(),
  usage: z.unknown().optional(),
})

const readOpenAi = async (events: AsyncIterable<string>, publish: (value: string) => void) => {
  for await (const data of events) {
    const event = openAiEvent.parse(JSON.parse(data))
    if (event.type === 'response.output_text.delta' && event.delta) {
      publish(event.delta)
    }
    if (
      event.type === 'response.completed' ||
      event.type === 'response.incomplete' ||
      event.type === 'response.failed'
    ) {
      return event.response
    }
    if (event.type === 'error') {
      return undefined
    }
  }
  return undefined
}

const readOpenRouter = async (events: AsyncIterable<string>, publish: (value: string) => void) => {
  let content = ''
  let refusal = ''
  let finish: string | undefined
  let model: string | undefined
  let usage: unknown
  for await (const data of events) {
    if (data === '[DONE]') {
      return {choices: [{finish_reason: finish, message: {content, refusal}}], model, usage}
    }
    const event = routerEvent.parse(JSON.parse(data))
    const choice = event.choices?.[0]
    if ((event.error !== undefined && event.error !== null) || choice?.finish_reason === 'error') {
      return undefined
    }
    finish = choice?.finish_reason ?? finish
    model = event.model ?? model
    usage = event.usage ?? usage
    refusal += choice?.delta?.refusal ?? ''
    const delta = choice?.delta?.content
    if (delta) {
      content += delta
      publish(delta)
    }
  }
  return undefined
}

export const readProviderStream = async (
  response: Response,
  provider: ModelProvider,
  signal: AbortSignal,
  publish: (value: string) => void,
): Promise<unknown> => {
  if (response.body === null) {
    return undefined
  }
  const events = eventData(response.body, signal)
  return provider === 'openai' ? readOpenAi(events, publish) : readOpenRouter(events, publish)
}
