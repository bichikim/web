import type {ConversationOutbox} from '@winter-love/character-conversation'
import {conversationOutbox} from '../../../../poffo/src/companion/conversation-archive'

const DATABASE = 'poffo-companion-cloud-outbox'
const OUTBOX = 'conversations'

const result = <Value>(request: IDBRequest<Value>) =>
  new Promise<Value>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

const openDatabase = () => {
  const request = indexedDB.open(DATABASE, 1)
  request.onupgradeneeded = () => request.result.createObjectStore(OUTBOX)
  return result(request)
}

const transact = async <Value>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<Value>,
  signal: AbortSignal,
) => {
  signal.throwIfAborted()
  const database = await openDatabase()
  try {
    signal.throwIfAborted()
    const transaction = database.transaction(OUTBOX, mode, {durability: 'strict'})
    const commit = Promise.withResolvers<void>()
    const abort = () => {
      try {
        transaction.abort()
      } catch {
        // The transaction has already finished.
      }
    }
    transaction.oncomplete = () => commit.resolve()
    transaction.onabort = () =>
      commit.reject(transaction.error ?? new DOMException('Cancelled', 'AbortError'))
    signal.addEventListener('abort', abort, {once: true})
    try {
      const [value] = await Promise.all([
        result(work(transaction.objectStore(OUTBOX))),
        commit.promise,
      ])
      return value
    } finally {
      signal.removeEventListener('abort', abort)
    }
  } finally {
    database.close()
  }
}

export const createCloudOutbox = (
  accountScope: string,
  characterId: string,
): ConversationOutbox => {
  const key = [accountScope, characterId]
  return {
    async read(signal) {
      const saved: unknown = await transact('readonly', (store) => store.get(key), signal)
      return saved === undefined ? null : conversationOutbox.parse(saved)
    },
    async write(state, signal) {
      if (state === null) {
        await transact('readwrite', (store) => store.delete(key), signal)
      } else {
        await transact('readwrite', (store) => store.put(state, key), signal)
      }
    },
  }
}
