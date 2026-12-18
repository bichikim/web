// oxlint-disable eslint-js/camelcase -- The OpenRouter catalog defines these fields.
import {z} from 'zod'
import type {CompanionModel} from '../../companion/model-settings.js'
import {readJson} from './http.js'

// OpenAI's model API does not return context limits. These are the published context windows.
const GPT_4_1_MINI_WINDOW = 1_047_576
const GPT_6_WINDOW = 1_050_000
const openAiWindows = new Map([
  ['gpt-4.1-mini', GPT_4_1_MINI_WINDOW],
  ['gpt-4.1-mini-2025-04-14', GPT_4_1_MINI_WINDOW],
  ['gpt-6-astra', GPT_6_WINDOW],
  ['gpt-6-luna', GPT_6_WINDOW],
  ['gpt-6.1-terra', GPT_6_WINDOW],
  ['gpt-6.2-astra', GPT_6_WINDOW],
  ['gpt-6.2-sol', GPT_6_WINDOW],
])

const CATALOG_MAXIMUM_BYTES = 3_000_000
const CATALOG_TIMEOUT_MS = 750
const CATALOG_TTL_MS = 3_600_000
const FAILED_CATALOG_TTL_MS = 60_000

const modelSchema = z.object({
  canonical_slug: z.string().nullish(),
  context_length: z.int().positive(),
  id: z.string(),
})
const catalogSchema = z.object({data: z.array(z.unknown())})

const catalogs = new WeakMap<
  typeof fetch,
  {expires: number; readonly windows: Promise<ReadonlyMap<string, number> | undefined>}
>()

const loadOpenRouterWindows = async (
  key: string,
  requestFetch: typeof fetch,
): Promise<ReadonlyMap<string, number> | undefined> => {
  const response = await requestFetch('https://openrouter.ai/api/v1/models', {
    headers: {Authorization: `Bearer ${key}`},
    redirect: 'manual',
    signal: AbortSignal.timeout(CATALOG_TIMEOUT_MS),
  }).catch(() => undefined)
  if (response?.ok !== true) {
    await response?.body?.cancel().catch(() => undefined)
    return undefined
  }
  const result = catalogSchema.safeParse(await readJson(response, CATALOG_MAXIMUM_BYTES))
  if (!result.success) {
    return undefined
  }
  const windows = new Map<string, number>()
  for (const model of result.data.data) {
    const parsed = modelSchema.safeParse(model)
    if (parsed.success) {
      const {canonical_slug: canonical, context_length: context, id} = parsed.data
      windows.set(id, context)
      if (canonical && !windows.has(canonical)) {
        windows.set(canonical, context)
      }
    }
  }
  return windows
}

const openRouterWindows = (key: string, requestFetch: typeof fetch) => {
  const catalog = catalogs.get(requestFetch)
  if (catalog !== undefined && Date.now() < catalog.expires) {
    return catalog.windows
  }
  const entry = {
    expires: Date.now() + CATALOG_TTL_MS,
    windows: loadOpenRouterWindows(key, requestFetch),
  }
  catalogs.set(requestFetch, entry)
  entry.windows.then((windows) => {
    if (windows === undefined) {
      entry.expires = Date.now() + FAILED_CATALOG_TTL_MS
    }
  })
  return entry.windows
}

export const readModelContextWindow = async (
  {model, provider}: CompanionModel,
  reportedModel: string | undefined,
  key: string,
  requestFetch = fetch,
): Promise<number | undefined> => {
  if (provider === 'openai') {
    return openAiWindows.get(reportedModel ?? model) ?? openAiWindows.get(model)
  }
  // The completion can come from a different model when the selected ID is a routing alias.
  return (await openRouterWindows(key, requestFetch))?.get(reportedModel ?? model)
}
