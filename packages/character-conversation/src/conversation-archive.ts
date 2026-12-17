import {createSignal, onCleanup} from 'solid-js'
import {
  type ArchivedTurn,
  type ConversationArchive,
  ConversationArchiveConflictError,
  type ConversationMessage,
  type ConversationOutboxState,
  type ConversationReply,
  type ConversationSummary,
  type PendingArchivedTurn,
  type SavedConversation,
} from './types'

interface LoadedArchive {
  readonly archive: ConversationArchive
  readonly compactionPrefixEnd: string | undefined
  readonly pending: PendingTurn[]
  readonly visible: Map<string, ArchivedTurn>
  readonly windowStart: string | undefined
  generation: string
  last: string | null
  needsReload: boolean
  next: string | null
  offline: boolean
  resetPending: boolean
  through: string | null
}

export interface PendingTurn {
  readonly message: ConversationMessage
  readonly turn: PendingArchivedTurn
}

type RestoreArchive = (snapshot: SavedConversation, pending: readonly PendingTurn[]) => void

export const compareSavedTurnIds = (left: string, right: string) =>
  left.length - right.length || left.localeCompare(right)

const pendingEntry = (turn: PendingArchivedTurn): PendingTurn => ({
  message: {content: turn.input, role: 'user'},
  turn,
})

const outboxState = (state: LoadedArchive): ConversationOutboxState | null =>
  state.pending.length === 0 && !state.resetPending
    ? null
    : {
        generation: state.generation,
        pending: state.pending.map(({turn}) => turn),
        resetPending: state.resetPending,
      }

const persistOutbox = async (
  archive: ConversationArchive,
  data: ConversationOutboxState | null,
  signal: AbortSignal,
) => {
  try {
    await archive.outbox?.write(data, signal)
    return true
  } catch {
    signal.throwIfAborted()
    return false
  }
}

const emptySnapshot = (generation: string): SavedConversation => ({
  context: [],
  generation,
  nextCursor: null,
  summary: null,
  through: null,
  turns: [],
})

const openArchive = async (
  archive: ConversationArchive,
  local: ConversationOutboxState | null,
  signal: AbortSignal,
) => {
  try {
    const snapshot = await archive.open(signal)
    signal.throwIfAborted()
    if (local === null) {
      return {local, offline: false, snapshot}
    }
    if (snapshot.generation !== local.generation) {
      await persistOutbox(archive, null, signal)
      return {local: null, offline: false, snapshot}
    }
    if (local.resetPending) {
      const generation = await archive.reset(local.generation, signal)
      await persistOutbox(archive, null, signal)
      return {local: null, offline: false, snapshot: emptySnapshot(generation)}
    }
    const synced = new Set(
      [...(snapshot.compactionPrefix ?? []), ...snapshot.context, ...snapshot.turns].map(
        ({source}) => source.id,
      ),
    )
    const pending = local.pending.filter(({source}) => !synced.has(source.id))
    const queued = pending.length > 0 ? {...local, pending} : null
    if (pending.length !== local.pending.length) {
      await persistOutbox(archive, queued, signal)
    }
    return {local: queued, offline: false, snapshot}
  } catch (cause) {
    signal.throwIfAborted()
    if (local === null) {
      throw cause
    }
    return {local, offline: true, snapshot: emptySnapshot(local.generation)}
  }
}

const toLoaded = (
  archive: ConversationArchive,
  {snapshot, local, offline}: Awaited<ReturnType<typeof openArchive>>,
  previous: LoadedArchive | null = null,
): LoadedArchive => {
  const windowStart = snapshot.turns[0]?.id
  const visible = previous?.visible ?? new Map<string, ArchivedTurn>()
  if (archive.outbox !== undefined) {
    snapshot.turns.forEach((turn) => visible.set(turn.id, turn))
  }
  return {
    archive,
    compactionPrefixEnd: snapshot.compactionPrefix?.at(-1)?.id,
    generation: snapshot.generation,
    last: snapshot.turns.at(-1)?.id ?? null,
    needsReload: snapshot.compactionPrefix?.length === 0,
    next:
      previous !== null && previous.windowStart === windowStart
        ? previous.next
        : snapshot.nextCursor,
    offline,
    pending: local?.pending.map(pendingEntry) ?? [],
    resetPending: local?.resetPending ?? false,
    through: snapshot.through,
    visible,
    windowStart,
  }
}

const clearArchivePosition = (state: LoadedArchive) => {
  state.last = null
  state.needsReload = false
  state.next = null
  state.through = null
  state.pending.length = 0
  state.visible.clear()
}

const resetArchive = async (state: LoadedArchive, signal: AbortSignal) => {
  if (state.archive.outbox !== undefined) {
    await state.archive.outbox.write(
      {generation: state.generation, pending: [], resetPending: true},
      signal,
    )
    signal.throwIfAborted()
    state.resetPending = true
    clearArchivePosition(state)
    if (state.offline) {
      return
    }
  }
  try {
    const generation = await state.archive.reset(state.generation, signal)
    signal.throwIfAborted()
    await persistOutbox(state.archive, null, signal)
    state.generation = generation
    state.offline = false
    state.resetPending = false
    clearArchivePosition(state)
  } catch (cause) {
    signal.throwIfAborted()
    if (!state.resetPending) {
      throw cause
    }
    state.offline = true
  }
}

const archiveWrites = (current: () => LoadedArchive | null) => {
  const ids = new WeakMap<ConversationMessage, string>()
  const [saveError, setSaveError] = createSignal<string | null>(null)
  const flush = async (
    state: LoadedArchive,
    signal: AbortSignal,
    onAppend?: (turn: ArchivedTurn) => void,
  ) => {
    const persisted = await persistOutbox(state.archive, outboxState(state), signal)
    let acknowledged = 0
    try {
      // oxlint-disable no-await-in-loop -- Each saved turn supplies the cursor for the next turn.
      while (acknowledged < state.pending.length) {
        const {message, turn} = state.pending[acknowledged]!
        const id = await state.archive.append(state.generation, state.last, turn, signal)
        signal.throwIfAborted()
        if (
          state.archive.outbox === undefined ||
          state.last === null ||
          compareSavedTurnIds(id, state.last) > 0
        ) {
          state.last = id
          if (state.archive.outbox !== undefined) {
            const archived = {...turn, id}
            state.visible.set(id, archived)
            onAppend?.(archived)
          }
        }
        ids.set(message, id)
        acknowledged += 1
      }
      // oxlint-enable no-await-in-loop
      setSaveError(null)
      return true
    } catch (cause) {
      signal.throwIfAborted()
      if (cause instanceof ConversationArchiveConflictError) {
        state.needsReload = true
      }
      setSaveError(
        state.archive.outbox !== undefined && persisted
          ? '기기에 보관했어요. 연결되면 대화 기록을 저장합니다.'
          : '답변은 받았지만 대화 기록을 저장하지 못했어요.',
      )
      return false
    } finally {
      // The stored batch can be replayed with the same turn IDs if the request is interrupted.
      if (acknowledged > 0 && !signal.aborted) {
        state.pending.splice(0, acknowledged)
        await persistOutbox(state.archive, outboxState(state), signal)
      }
    }
  }
  return {
    clearSaveError: () => setSaveError(null),
    async compact(
      messages: readonly ConversationMessage[],
      result: ConversationSummary,
      signal: AbortSignal,
    ) {
      const state = current()
      if (state === null) {
        return result
      }
      const outgoing = messages[result.messageCount - 2]
      const through = outgoing === undefined ? undefined : ids.get(outgoing)
      if (through === undefined) {
        return undefined
      }
      await state.archive.compact(
        state.generation,
        {from: state.through, summary: result.text, through},
        signal,
      )
      signal.throwIfAborted()
      state.through = through
      if (through === state.compactionPrefixEnd) {
        state.needsReload = true
      }
      return result
    },
    hasPending: () => {
      const state = current()
      return state !== null && (state.resetPending || state.pending.length > 0)
    },
    idOf: (message: ConversationMessage) => ids.get(message),
    retry: flush,
    async save(message: ConversationMessage, answer: ConversationReply, signal: AbortSignal) {
      const state = current()
      if (state === null) {
        return undefined
      }
      const source = {at: Date.now(), id: globalThis.crypto.randomUUID()}
      const entry = {message, turn: {answer, input: message.content, source}}
      state.pending.push(entry)
      await flush(state, signal).catch((cause: unknown) => {
        const index = state.pending.indexOf(entry)
        if (state.archive.outbox === undefined && index >= 0) {
          state.pending.splice(index, 1)
        }
        throw cause
      })
      return source
    },
    saveError,
    showPending(reset: boolean) {
      setSaveError(
        reset
          ? '연결되면 서버에도 대화 초기화가 반영됩니다.'
          : '기기에 보관했어요. 연결되면 대화 기록을 저장합니다.',
      )
    },
    track: (message: ConversationMessage, id: string) => ids.set(message, id),
  }
}

const restoreLoaded = async (
  state: LoadedArchive,
  snapshot: SavedConversation,
  signal: AbortSignal,
  {
    restore,
    retry,
    showPending,
  }: Pick<ReturnType<typeof archiveWrites>, 'retry' | 'showPending'> & {
    restore: RestoreArchive
  },
) => {
  const appended: ArchivedTurn[] = []
  if (state.pending.length > 0 || state.resetPending) {
    if (state.offline) {
      showPending(state.resetPending)
    } else {
      await retry(state, signal, (turn) => appended.push(turn))
    }
  }
  signal.throwIfAborted()
  const turns =
    state.archive.outbox === undefined
      ? snapshot.turns
      : [...state.visible.values()].sort((left, right) => compareSavedTurnIds(left.id, right.id))
  restore({...snapshot, context: [...snapshot.context, ...appended], turns}, state.pending)
}

const readArchivePage = async (state: LoadedArchive, before: string, signal: AbortSignal) => {
  const page = await state.archive.page(state.generation, before, signal)
  signal.throwIfAborted()
  state.next = page.nextCursor
  if (state.archive.outbox === undefined) {
    return page.turns
  }
  const unique = page.turns.filter(({id}) => !state.visible.has(id))
  unique.forEach((turn) => state.visible.set(turn.id, turn))
  return unique
}

export const useConversationArchive = () => {
  const [activity, setActivity] = createSignal<'idle' | 'working' | 'restored-outbox'>('idle')
  const busy = () => activity() !== 'idle'
  const canResetWhileOpening = () => activity() === 'restored-outbox'
  const [hasOlder, setHasOlder] = createSignal(false)
  const [error, setError] = createSignal<string | null>(null)
  let controller: AbortController | null = null
  let loaded: LoadedArchive | null = null
  let paging = false
  const {clearSaveError, retry, showPending, ...writes} = archiveWrites(() => loaded)

  const clear = () => {
    controller?.abort()
    controller = null
    loaded = null
    paging = false
    setActivity('idle')
    setHasOlder(false)
    setError(null)
    clearSaveError()
  }
  onCleanup(clear)

  const whileBusy = async (signal: AbortSignal, operation: () => Promise<boolean>) => {
    setActivity('working')
    try {
      return await operation()
    } finally {
      if (!signal.aborted) {
        setActivity('idle')
      }
    }
  }

  const open = async (archive: ConversationArchive, restore: RestoreArchive) => {
    const previous = loaded?.archive === archive ? loaded : null
    clear()
    const request = new AbortController()
    controller = request
    return whileBusy(request.signal, async () => {
      const memory = previous === null ? null : outboxState(previous)
      const local = memory ?? (await archive.outbox?.read(request.signal)) ?? null
      request.signal.throwIfAborted()
      if (previous === null && local !== null) {
        const cached = emptySnapshot(local.generation)
        loaded = toLoaded(archive, {local, offline: true, snapshot: cached})
        restore(cached, loaded.pending)
        showPending(loaded.resetPending)
        if (!loaded.resetPending) {
          setActivity('restored-outbox')
        }
      }
      const result = await openArchive(archive, local, request.signal)
      request.signal.throwIfAborted()
      setActivity('working')
      if (result.offline && previous !== null) {
        loaded = previous
        previous.offline = true
        showPending(previous.resetPending)
        setHasOlder(previous.next !== null)
        return false
      }
      const sameGeneration = previous?.generation === result.snapshot.generation ? previous : null
      const state = toLoaded(archive, result, sameGeneration)
      loaded = state
      setHasOlder(state.next !== null)
      await restoreLoaded(state, result.snapshot, request.signal, {restore, retry, showPending})
      return !state.offline
    }).catch(() => {
      if (!request.signal.aborted) {
        setError('대화 기록을 불러오지 못했어요.')
      }
      return false
    })
  }

  const older = async (prepend: (turns: readonly ArchivedTurn[]) => void) => {
    const state = loaded
    const signal = controller?.signal
    if (state === null || signal === undefined || state.next === null || paging || busy()) {
      return false
    }
    paging = true
    setError(null)
    try {
      const page = await readArchivePage(state, state.next, signal)
      signal.throwIfAborted()
      prepend(page)
      setHasOlder(state.next !== null)
      return true
    } catch {
      if (!signal.aborted && loaded === state) {
        setError('이전 대화를 불러오지 못했어요.')
      }
      return false
    } finally {
      if (loaded === state) {
        paging = false
      }
    }
  }

  return {
    ...writes,
    busy,
    canResetWhileOpening,
    clear,
    error,
    hasOlder,
    knows: (archive: ConversationArchive) => loaded?.archive === archive,
    older,
    open,
    ready: (archive: ConversationArchive) =>
      loaded?.archive === archive && !loaded.offline && !loaded.needsReload,
    async reset() {
      const state = loaded
      if (state === null) {
        return true
      }
      controller?.abort()
      const request = new AbortController()
      controller = request
      paging = false
      setError(null)
      return whileBusy(request.signal, async () => {
        await resetArchive(state, request.signal)
        if (state.resetPending) {
          showPending(true)
        } else {
          clearSaveError()
        }
        setHasOlder(false)
        return true
      }).catch(() => {
        if (!request.signal.aborted) {
          setError('대화 기록을 지우지 못했어요. 다시 시도해 주세요.')
        }
        return false
      })
    },
    async retrySave(restore: RestoreArchive) {
      const state = loaded
      const signal = controller?.signal
      if (state === null || signal === undefined || busy() || !writes.hasPending()) {
        return false
      }
      if (state.archive.outbox !== undefined) {
        return open(state.archive, restore)
      }
      return whileBusy(signal, () => retry(state, signal)).catch(() => false)
    },
  }
}
