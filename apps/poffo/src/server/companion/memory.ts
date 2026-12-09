import {conversationSummaryPrompt} from '../../companion/conversation-context.js'
import {
  MAXIMUM_MEMORY_CANDIDATES,
  type MemorySource,
  readMemorySummary,
} from '../../companion/memory.js'
import type {Message} from './generate-reply.js'
import {embedMemoryText, indexMemories} from './memory-embeddings.js'
import type {CompanionMemoryFact, CompanionMemoryStore, CompanionMemoryWrite} from './types.js'

const TEXT_SEARCH_BUDGET_MS = 1_100
const RECALL_BUDGET_MS = 1_500
const MAXIMUM_QUERY_LENGTH = 600
const SEARCH_USER_MESSAGES = 2
const MAXIMUM_RECALLED_MEMORIES = 6
const PRIORITY_TEXT_MATCHES = 2
const STORE_TIMEOUT_MS = 4_000

export interface MemorySourceMessage extends Message {
  readonly source?: MemorySource | undefined
}

export interface MemoryAccess {
  readonly key: string | undefined
  readonly signal: AbortSignal
  readonly store: CompanionMemoryStore
  readonly userId: string
}

const memoryFacts = (facts: readonly CompanionMemoryFact[]) =>
  JSON.stringify(facts.map(({category, key, text}) => ({category, key, text})))

export const memoryForReply = (facts: readonly CompanionMemoryFact[]): readonly Message[] =>
  facts.length === 0
    ? []
    : [
        {
          content: `Relevant long-term user memory for reference:\n${memoryFacts(facts)}`,
          role: 'assistant',
        },
      ]

export const summaryWithMemory = (
  messages: readonly MemorySourceMessage[],
  summary: string | undefined,
  existing: readonly CompanionMemoryFact[],
): readonly Message[] =>
  conversationSummaryPrompt(
    messages.map(({content, role, source}, index) => ({
      content:
        role === 'user' && source !== undefined ? `[Source message ${index}] ${content}` : content,
      role,
    })),
    summary,
    [
      'The summary continues this conversation. The memories will be reused in future, separate conversations.',
      'For each fact in a source message, decide whether it should still apply after this conversation ends.',
      'Keep one-time, time-limited, trial, or current-task details in summary only, even if explicitly requested.',
      'Example: “Call me Moss from now on” is a memory. “Call me Moss for tonight” is summary only.',
      'Only store lasting user facts, preferences, and project decisions explicitly confirmed by the user.',
      `Return up to ${MAXIMUM_MEMORY_CANDIDATES} memories. If uncertain about persistence, leave the item out.`,
      'Only numbered user messages may support a memory.',
      'Cite one zero-based sourceIndex and an exact short quote as evidence.',
      'Never store secrets, sensitive personal information, guesses, or assistant suggestions in memories.',
      'Use a short lowercase ASCII key describing the fact or preference, independent of its value.',
      'Use saved memories only to classify candidates. ' +
        'Base the summary on the supplied conversation and earlier summary.',
      'For each candidate, set decision to new, changed, unchanged, or temporary before writing its text.',
      'Use new for a lasting fact without a saved equivalent. Use changed only if the user gives a different value.',
      'Reuse the existing key for changed and cite the newer statement.',
      'Use unchanged when the same fact and value are restated or reconfirmed, even in different words.',
      'Example: “likes pale blue” and “likes light blue” describe the same value and are unchanged.',
      'Use temporary for anything limited to a particular time, trial, or task. ' +
        'Omit it if no classification is needed.',
      'Return JSON with summary and memories. Each memory has decision, category, key, text, sourceIndex and evidence.',
      'The category must be one of fact, preference, or project.',
    ],
    [
      'Write the summary using the conversation above. Exclude facts that appear only in the comparison data below.',
      'Then classify memory candidates using these existing saved memories as reference data only:',
      memoryFacts(existing),
    ].join('\n'),
  )

const recallQuery = (messages: readonly Message[]) =>
  messages
    .filter(({role}) => role === 'user')
    .slice(-SEARCH_USER_MESSAGES)
    .map(({content}) => content)
    .join('\n')
    .slice(-MAXIMUM_QUERY_LENGTH)

export const recallMemories = async (
  {key, signal: parent, store, userId}: MemoryAccess,
  messages: readonly Message[],
): Promise<readonly CompanionMemoryFact[]> => {
  const query = recallQuery(messages)
  const signal = AbortSignal.any([parent, AbortSignal.timeout(RECALL_BUDGET_MS)])
  const textSignal = AbortSignal.any([signal, AbortSignal.timeout(TEXT_SEARCH_BUDGET_MS)])
  const lexical = await store.search(userId, query, textSignal).catch(() => {
    if (!parent.aborted) {
      console.warn('companion_memory_text_search_failed', {
        reason: textSignal.aborted ? 'timeout' : 'database',
      })
    }
    return undefined
  })
  if (lexical === undefined) {
    return []
  }
  const {hasVectors, matches} = lexical
  if (!key || !hasVectors || signal.aborted) {
    return matches.slice(0, MAXIMUM_RECALLED_MEMORIES)
  }
  try {
    const [embedding] = await embedMemoryText(key, [query], signal)
    const semantic = embedding === undefined ? [] : await store.nearest(userId, embedding, signal)
    const ranked = [...matches.slice(0, PRIORITY_TEXT_MATCHES), ...semantic, ...matches]
    const unique = new Map<string, CompanionMemoryFact>()
    for (const fact of ranked) {
      unique.set(fact.key, fact)
    }
    return [...unique.values()].slice(0, MAXIMUM_RECALLED_MEMORIES)
  } catch {
    return matches.slice(0, MAXIMUM_RECALLED_MEMORIES)
  }
}

export const saveSummarizedMemories = async (
  {key, signal: parent, store, userId}: MemoryAccess,
  messages: readonly MemorySourceMessage[],
  text: string,
): Promise<boolean> => {
  const parsed = readMemorySummary(text)
  if (parsed === undefined) {
    return false
  }
  const now = Date.now()
  const grounded = parsed.memories.flatMap(
    ({decision, sourceIndex, ...fact}): CompanionMemoryWrite[] => {
      if (decision !== 'new' && decision !== 'changed') {
        return []
      }
      const message = messages[sourceIndex]
      if (
        message?.role !== 'user' ||
        message.source === undefined ||
        !message.content.includes(fact.evidence)
      ) {
        return []
      }
      return [{...fact, observedAt: Math.min(message.source.at, now), sourceId: message.source.id}]
    },
  )
  if (grounded.length === 0) {
    return true
  }
  const signal = AbortSignal.any([parent, AbortSignal.timeout(STORE_TIMEOUT_MS)])
  try {
    const rows = await store.save(userId, grounded, signal)
    await indexMemories(store, rows, key, parent)
    return true
  } catch {
    console.warn('companion_memory_save_failed')
    return false
  }
}
