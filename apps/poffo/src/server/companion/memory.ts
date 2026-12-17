import {conversationSummaryPrompt} from '../../companion/conversation-context.js'
import {
  MAXIMUM_ACCOUNT_MEMORIES,
  MAXIMUM_MEMORY_CANDIDATES,
  MAXIMUM_MEMORY_REVIEW_ITEMS,
  type MemoryRetirement,
  type MemorySource,
  readMemorySummary,
} from '../../companion/memory.js'
import type {Message} from './generate-reply.js'
import {embedMemoryText} from './memory-embeddings.js'
import {DAY_SECONDS} from './postgres-quota-store.js'
import type {
  CompanionMemoryFact,
  CompanionMemoryReference,
  CompanionMemoryRetirement,
  CompanionMemoryStore,
  CompanionMemoryWrite,
  CompanionRateLimit,
} from './types.js'

const TEXT_SEARCH_BUDGET_MS = 1_100
const RECALL_BUDGET_MS = 1_500
const MAXIMUM_QUERY_LENGTH = 600
const SEARCH_USER_MESSAGES = 2
const MAXIMUM_RECALLED_MEMORIES = 6
const PRIORITY_TEXT_MATCHES = 2
const DAILY_ACCOUNT_EMBEDDINGS = 100
const DAILY_GLOBAL_EMBEDDINGS = 1000

export interface MemorySourceMessage extends Message {
  readonly source?: MemorySource | undefined
}

export interface MemoryAccess {
  readonly fetch?: typeof fetch | undefined
  readonly key: string | undefined
  readonly signal: AbortSignal
  readonly store: CompanionMemoryStore
  readonly userId: string
}

const memoryFacts = (facts: readonly CompanionMemoryFact[]) =>
  JSON.stringify(facts.map(({category, key, text}) => ({category, key, text})))

const RETIREMENT_INSTRUCTIONS = [
  'The saved memory list is full. Independently complete both reviews and return both lists in this response. ' +
    'Continue both reviews after finding a candidate or freeing enough space for new memories.',
  `Duplicates review: compare saved memories with each other. Return up to ${MAXIMUM_MEMORY_REVIEW_ITEMS} ` +
    'redundant copies as {key, keepKey}, even if the current conversation never mentions them.',
  'The retained copy must include every durable detail of the redundant copy. Keep one key per group. ' +
    'Leave contradictory or merely related facts alone.',
  `Obsolete review: compare saved memories with numbered user messages. Return up to ${MAXIMUM_MEMORY_REVIEW_ITEMS} ` +
    'saved facts the user explicitly says no longer apply or need keeping, as {key, sourceIndex, evidence}.',
  'Copy evidence verbatim from the numbered user message. Use the number in its [Source message N] label. ' +
    'Do not choose a memory as keepKey if it belongs in obsolete.',
  'Example: if two saved journal rules have the same meaning and the user says a separate project is finished, ' +
    'include the redundant journal rule in duplicates and the finished project in obsolete.',
  'Do not retire a memory based on age, lack of recent mention, or because the new memory is newer. ' +
    'Keep durable or explicitly important memories when unsure.',
]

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
      'Use new for a lasting fact without a saved equivalent. Use changed only for a different value ' +
        'or an enduring detail to merge into a saved fact about the same subject.',
      'Reuse the existing key for changed and cite the newer statement.',
      'List new memories in order of their lasting usefulness, with the most useful first.',
      'Use unchanged when the same fact and value are restated or reconfirmed, even in different words.',
      'Example: “likes pale blue” and “likes light blue” describe the same value and are unchanged.',
      'Use temporary for anything limited to a particular time, trial, or task. ' +
        'Omit it if no classification is needed.',
      'Return JSON with summary, memories, duplicates, and obsolete. Each memory has decision, category, key, text, ' +
        'sourceIndex and evidence.',
      'The category must be one of fact, preference, or project.',
      ...(existing.length >= MAXIMUM_ACCOUNT_MEMORIES
        ? RETIREMENT_INSTRUCTIONS
        : [
            'The saved memory list is below its limit. Return empty duplicates and obsolete arrays.',
          ]),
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
  {fetch: requestFetch, key, signal: parent, store, userId}: MemoryAccess,
  messages: readonly Message[],
  rateLimit: CompanionRateLimit,
  recordCost?: (cost: number) => void,
) => {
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
    return {hasDueWrites: false, memories: []}
  }
  const {hasDueWrites, hasVectors, matches} = lexical
  const textMatches = {hasDueWrites, memories: matches.slice(0, MAXIMUM_RECALLED_MEMORIES)}
  if (!key || !hasVectors || signal.aborted) {
    return textMatches
  }
  try {
    const allowed =
      (await rateLimit(
        `memory:recall:embedding:account:${userId}`,
        DAILY_ACCOUNT_EMBEDDINGS,
        DAY_SECONDS,
      )) &&
      (await rateLimit('memory:recall:embedding:global', DAILY_GLOBAL_EMBEDDINGS, DAY_SECONDS))
    if (!allowed || signal.aborted) {
      return textMatches
    }
    const [embedding] = await embedMemoryText(key, [query], {
      fetch: requestFetch,
      recordCost,
      signal,
    })
    const semantic = embedding === undefined ? [] : await store.nearest(userId, embedding, signal)
    const ranked = [...matches.slice(0, PRIORITY_TEXT_MATCHES), ...semantic, ...matches]
    const unique = new Map<string, CompanionMemoryFact>()
    for (const fact of ranked) {
      unique.set(fact.key, fact)
    }
    return {hasDueWrites, memories: [...unique.values()].slice(0, MAXIMUM_RECALLED_MEMORIES)}
  } catch {
    return textMatches
  }
}

export const summarizedMemoryBatch = (
  messages: readonly MemorySourceMessage[],
  text: string,
  references: readonly CompanionMemoryReference[],
) => {
  const parsed = readMemorySummary(text)
  if (parsed === undefined) {
    return {memories: [], retirements: []}
  }
  const now = Date.now()
  const grounded = parsed.memories.flatMap(
    ({decision, sourceIndex, ...fact}): CompanionMemoryWrite[] => {
      if (decision !== 'new' && decision !== 'changed') {
        return []
      }
      const source = groundedSource(messages[sourceIndex], fact.evidence)
      return source === undefined
        ? []
        : [{...fact, observedAt: Math.min(source.at, now), sourceId: source.id}]
    },
  )
  const retirements = reviewedRetirements(parsed.retirements, references, messages, grounded)
  return {memories: grounded, retirements}
}

const groundedSource = (message: MemorySourceMessage | undefined, evidence: string) =>
  message?.role === 'user' && message.content.includes(evidence) ? message.source : undefined

const reviewedRetirements = (
  proposed: readonly MemoryRetirement[],
  references: readonly CompanionMemoryReference[],
  messages: readonly MemorySourceMessage[],
  writes: readonly CompanionMemoryWrite[],
): readonly CompanionMemoryRetirement[] => {
  if (references.length < MAXIMUM_ACCOUNT_MEMORIES || proposed.length === 0) {
    return []
  }
  const known = new Map(references.map((reference) => [reference.key, reference]))
  const retained = new Set([
    ...writes.map(({key}) => key),
    ...proposed.flatMap((item) =>
      item.reason === 'duplicate' &&
      item.key !== item.keepKey &&
      known.has(item.key) &&
      known.has(item.keepKey)
        ? [item.keepKey]
        : [],
    ),
  ])
  return proposed.flatMap((item): CompanionMemoryRetirement[] => {
    const match = known.get(item.key)
    if (match === undefined || retained.has(item.key)) {
      return []
    }
    const {id, sourceId} = match
    if (item.reason === 'obsolete') {
      return groundedSource(messages[item.sourceIndex], item.evidence) === undefined
        ? []
        : [{id, keep: null, sourceId}]
    }
    const keep = known.get(item.keepKey)
    return keep === undefined || keep.id === id
      ? []
      : [{id, keep: {id: keep.id, sourceId: keep.sourceId}, sourceId}]
  })
}
