import {EXPLORATION_PATH} from '../game/exploration-contract'
import {explorationStory} from './exploration-story'
import {
  createServer as createHttpServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http'
import {STORY_PATH, type StoryResult} from '../experiments/event-composition/story-contract'
import {generateStory} from './event-brief/generate-story'
import {readJson} from './read-json'
import {HTTP_STATUS} from './http-status'
import type {StoryConfiguration, StoryDiagnostics, StoryProvider} from './event-story/types'
import {
  STORY_MODELS_PATH,
  storyRequestSchema,
} from '../experiments/event-composition/model-contract'
import {modelCatalog} from './event-story/model-catalog'
import type {StoryAccess} from './story-access'
const GENERATION_MILLISECONDS = 120000
const MAXIMUM_HEADERS = 8192
const REQUEST_MILLISECONDS = 10000
const json = (response: ServerResponse, status: number, body: unknown) => {
  if (!response.destroyed) {
    response.writeHead(status, {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    })
    response.end(JSON.stringify(body))
  }
}
const statusCode = (result: StoryResult): number => {
  if (result.ok) {
    return HTTP_STATUS.ok
  }
  switch (result.code) {
    case 'input':
      return HTTP_STATUS.badRequest
    case 'busy':
      return HTTP_STATUS.busy
    case 'configuration':
      return HTTP_STATUS.unavailable
    case 'timeout':
      return HTTP_STATUS.upstreamTimeout
    case 'cancelled':
      return HTTP_STATUS.cancelled
    case 'provider':
    case 'output':
      return HTTP_STATUS.upstreamError
    default: {
      const unreachable: never = result.code
      return unreachable
    }
  }
}
const admissionStatus = {
  budget: HTTP_STATUS.tooManyRequests,
  configuration: HTTP_STATUS.unavailable,
  unauthorized: HTTP_STATUS.unauthorized,
}

const admitGeneration = (
  access: StoryAccess,
  provider: StoryProvider,
  request: IncomingMessage,
  response: ServerResponse,
): boolean => {
  const {authorization} = request.headers
  const admission =
    provider.kind === 'ollama'
      ? access.reserveLocalGeneration(authorization)
      : access.reservePaidGeneration(authorization)
  if (admission === null) {
    return true
  }
  json(response, admissionStatus[admission], {
    code: admission === 'budget' ? 'busy' : 'configuration',
    ok: false,
  })
  return false
}

type RequestHandler = (request: IncomingMessage, response: ServerResponse) => Promise<boolean>
interface CreateServerOptions {
  readonly access: StoryAccess
  readonly journey?: RequestHandler
}
export const createServer = (configuration: StoryConfiguration, options: CreateServerOptions) => {
  let running = false
  const handleStory = async (
    request: IncomingMessage,
    response: ServerResponse,
    exploration = false,
  ) => {
    const body = await readJson(request)
    const parsed = storyRequestSchema.safeParse(body.ok ? body.data : null)
    const provider = exploration
      ? configuration.entries.find(
          (entry) => entry.kind === 'openai' && entry.model === 'gpt-6-luna',
        )
      : parsed.success
        ? configuration.entries.find(
            (entry) =>
              entry.kind === parsed.data.selection.provider &&
              entry.model === parsed.data.selection.model,
          )
        : undefined
    if ((!exploration && !parsed.success) || provider === undefined || running) {
      const result: StoryResult = {
        code: (!exploration && !parsed.success) || provider === undefined ? 'input' : 'busy',
        ok: false,
      }
      json(response, statusCode(result), result)
      return
    }
    if (
      response.destroyed ||
      request.aborted ||
      !admitGeneration(options.access, provider, request, response)
    ) {
      return
    }
    running = true
    const controller = new AbortController()
    const disconnect = () => controller.abort()
    response.once('close', disconnect)
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(GENERATION_MILLISECONDS),
    ])
    const requestId = crypto.randomUUID()
    const reportDiagnostic: StoryDiagnostics = (diagnostic) =>
      console.warn('to-the-x.event-story', {
        ...diagnostic,
        model: provider.model,
        provider: provider.kind,
        requestId,
      })
    try {
      const result = exploration
        ? await explorationStory(body.ok ? body.data : null, provider, signal)
        : parsed.success
          ? await generateStory(parsed.data.draft, provider, signal, {
              onDiagnostic: reportDiagnostic,
              player: parsed.data.player,
            })
          : {code: 'input' as const, ok: false as const}
      json(response, statusCode(result), result)
    } finally {
      running = false
      response.off('close', disconnect)
    }
  }
  const handleRequest = async (request: IncomingMessage, response: ServerResponse) => {
    if (await options.journey?.(request, response)) {
      return
    }
    const {origin} = request.headers
    if (!options.access.allowsOrigin(origin)) {
      json(response, HTTP_STATUS.forbidden, {code: 'input', ok: false})
    } else if (request.method === 'POST' && request.url === EXPLORATION_PATH) {
      await handleStory(request, response, true)
    } else if (request.method === 'POST' && request.url === STORY_PATH) {
      await handleStory(request, response)
    } else if (request.method === 'GET' && request.url === STORY_MODELS_PATH) {
      json(response, HTTP_STATUS.ok, modelCatalog(configuration))
    } else if (request.method === 'GET' && request.url === '/api/health') {
      json(response, HTTP_STATUS.ok, {
        configured: configuration.entries.length > 0,
        service: 'to-the-x',
      })
    } else {
      json(response, HTTP_STATUS.notFound, {code: 'input', ok: false})
    }
  }
  return createHttpServer(
    {maxHeaderSize: MAXIMUM_HEADERS, requestTimeout: REQUEST_MILLISECONDS},
    (request, response) => {
      handleRequest(request, response).catch(() =>
        json(response, HTTP_STATUS.internalError, {code: 'provider', ok: false}),
      )
    },
  )
}
