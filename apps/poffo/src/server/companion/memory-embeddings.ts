// oxlint-disable eslint-js/camelcase -- The embeddings API defines these fields.
import {z} from 'zod'
import {MEMORY_VECTOR_DIMENSIONS} from '../../companion/memory.js'
import {readJson} from './http.js'
import type {CompanionMemoryStore, CompanionPendingMemory} from './types.js'

const EMBEDDING_MODEL = 'text-embedding-3-small'
const MAXIMUM_EMBEDDING_RESPONSE_BYTES = 800_000
const INDEX_TIMEOUT_MS = 4_000

const embeddings = z.object({
  data: z.array(
    z.object({
      embedding: z.array(z.number()).length(MEMORY_VECTOR_DIMENSIONS),
      index: z.int().nonnegative(),
    }),
  ),
})

export const embedMemoryText = async (
  key: string,
  input: readonly string[],
  signal: AbortSignal,
  requestFetch = fetch,
): Promise<readonly (readonly number[])[]> => {
  const response = await requestFetch('https://api.openai.com/v1/embeddings', {
    body: JSON.stringify({
      dimensions: MEMORY_VECTOR_DIMENSIONS,
      encoding_format: 'float',
      input,
      model: EMBEDDING_MODEL,
    }),
    headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json'},
    method: 'POST',
    redirect: 'manual',
    signal,
  })
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined)
    throw new Error('Companion memory embeddings could not be generated')
  }
  const {data} = embeddings.parse(await readJson(response, MAXIMUM_EMBEDDING_RESPONSE_BYTES))
  const ordered = data.sort((left, right) => left.index - right.index)
  if (ordered.length !== input.length || ordered.some(({index}, position) => index !== position)) {
    throw new Error('Invalid companion memory embedding indices')
  }
  return ordered.map(({embedding}) => embedding)
}

export const indexMemories = async (
  store: CompanionMemoryStore,
  rows: readonly CompanionPendingMemory[],
  {
    fetch: requestFetch,
    key,
  }: {readonly fetch?: typeof fetch | undefined; readonly key: string | undefined},
  parent: AbortSignal,
): Promise<void> => {
  if (!key || rows.length === 0) {
    return
  }
  const signal = AbortSignal.any([parent, AbortSignal.timeout(INDEX_TIMEOUT_MS)])
  try {
    const vectors = await embedMemoryText(
      key,
      rows.map(({text}) => text),
      signal,
      requestFetch,
    )
    await store.index(
      rows.flatMap((row, index) => {
        const embedding = vectors[index]
        return embedding === undefined ? [] : [{...row, embedding}]
      }),
      signal,
    )
  } catch {
    // Pending rows remain searchable as text and are eligible on the next maintenance run.
    console.warn('companion_memory_index_deferred')
  }
}
