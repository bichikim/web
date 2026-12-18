import type {
  ArchivedTurn,
  ConversationArchive,
  ConversationPage,
} from '@winter-love/character-conversation'
import {
  CONVERSATION_PAGE_SIZE,
  EMPTY_CONVERSATION_GENERATION,
  MAXIMUM_CONTEXT_TURNS,
} from '../../../../poffo/src/companion/conversation-archive'

const SCOPES = 'scopes'
const TURNS = 'turns'

interface Scope {
  readonly characterId: string
  readonly generation: string
  readonly last: number
  readonly summary: string | null
  readonly through: string | null
}

const empty = (characterId: string, generation = EMPTY_CONVERSATION_GENERATION): Scope => ({
  characterId,
  generation,
  last: 0,
  summary: null,
  through: null,
})
const result = <Value>(request: IDBRequest<Value>) =>
  new Promise<Value>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

const openDatabase = () => {
  const request = indexedDB.open('poffo-companion-conversations', 1)
  request.onupgradeneeded = () => {
    request.result.createObjectStore(SCOPES, {keyPath: 'characterId'})
    request.result.createObjectStore(TURNS, {keyPath: ['characterId', 'sequence']})
  }
  return result(request)
}

const useDatabase = async <Value>(
  mode: IDBTransactionMode,
  signal: AbortSignal,
  work: (scope: IDBObjectStore, turns: IDBObjectStore) => Promise<Value>,
) => {
  signal.throwIfAborted()
  const database = await openDatabase()
  try {
    signal.throwIfAborted()
    const transaction = database.transaction([SCOPES, TURNS], mode)
    const completion = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onabort = () =>
        reject(transaction.error ?? new DOMException('Cancelled', 'AbortError'))
    })
    // A failed request can abort the transaction before its owner awaits completion.
    completion.catch(() => undefined)
    const abort = () => transaction.abort()
    signal.addEventListener('abort', abort, {once: true})
    try {
      const value = await work(transaction.objectStore(SCOPES), transaction.objectStore(TURNS))
      await completion
      return value
    } finally {
      signal.removeEventListener('abort', abort)
    }
  } finally {
    database.close()
  }
}

const range = (characterId: string, min: number, max: number) =>
  IDBKeyRange.bound([characterId, min], [characterId, max])

const readTurns = (turns: IDBObjectStore, keys: IDBKeyRange, limit: number) =>
  new Promise<ArchivedTurn[]>((resolve, reject) => {
    const rows: ArchivedTurn[] = []
    const cursor = turns.openCursor(keys, 'prev')
    cursor.onerror = () => reject(cursor.error)
    cursor.onsuccess = () => {
      const row = cursor.result
      if (row === null || rows.length === limit) {
        resolve(rows)
      } else {
        const {answer, id, input, source}: ArchivedTurn = row.value
        rows.push({answer, id, input, source})
        row.continue()
      }
    }
  })

const toPage = (rows: ArchivedTurn[]): ConversationPage => {
  const turns = rows.slice(0, CONVERSATION_PAGE_SIZE)
  return {
    nextCursor: rows.length > CONVERSATION_PAGE_SIZE ? (turns.at(-1)?.id ?? null) : null,
    turns: turns.reverse(),
  }
}

export const createDeviceArchive = (characterId: string): ConversationArchive => {
  const readScope = async (store: IDBObjectStore): Promise<Scope> =>
    (await result<Scope | undefined>(store.get(characterId))) ?? empty(characterId)
  const requireScope = async (store: IDBObjectStore, generation: string) => {
    const scope = await readScope(store)
    if (scope.generation !== generation) {
      throw new Error('대화 기록이 바뀌었어요. 앱을 다시 열어 주세요.')
    }
    return scope
  }
  return {
    append: (generation, after, turn, signal) =>
      useDatabase('readwrite', signal, async (store, turns) => {
        const scope = await requireScope(store, generation)
        if (scope.last !== Number(after)) {
          throw new Error('대화 기록이 바뀌었어요. 앱을 다시 열어 주세요.')
        }
        const sequence = scope.last + 1
        const id = String(sequence)
        await Promise.all([
          result(turns.add({...turn, characterId, id, sequence})),
          result(store.put({...scope, last: sequence})),
        ])
        return id
      }),
    compact: (generation, prefix, signal) =>
      useDatabase('readwrite', signal, async (store) => {
        const scope = await requireScope(store, generation)
        if (scope.through !== prefix.from) {
          throw new Error('대화 요약이 이미 갱신됐어요.')
        }
        await result(store.put({...scope, summary: prefix.summary, through: prefix.through}))
      }),
    open: (signal) =>
      useDatabase('readonly', signal, async (store, turns) => {
        const scope = await readScope(store)
        const [page, context] = await Promise.all([
          readTurns(
            turns,
            range(characterId, 0, Number.MAX_SAFE_INTEGER),
            CONVERSATION_PAGE_SIZE + 1,
          ),
          readTurns(
            turns,
            range(characterId, Number(scope.through) + 1, Number.MAX_SAFE_INTEGER),
            MAXIMUM_CONTEXT_TURNS,
          ),
        ])
        return {
          ...toPage(page),
          context: context.reverse(),
          generation: scope.generation,
          summary: scope.summary,
          through: scope.through,
        }
      }),
    page: (generation, before, signal) =>
      useDatabase('readonly', signal, async (store, turns) => {
        await requireScope(store, generation)
        return toPage(
          await readTurns(
            turns,
            range(characterId, 0, Number(before) - 1),
            CONVERSATION_PAGE_SIZE + 1,
          ),
        )
      }),
    reset: (generation, signal) =>
      useDatabase('readwrite', signal, async (store, turns) => {
        await requireScope(store, generation)
        const replacement = globalThis.crypto.randomUUID()
        await Promise.all([
          result(turns.delete(range(characterId, 0, Number.MAX_SAFE_INTEGER))),
          result(store.put(empty(characterId, replacement))),
        ])
        return replacement
      }),
  }
}
