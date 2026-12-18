import {invoke} from '@tauri-apps/api/core'
import {type Accessor, batch, createEffect, createMemo, createSignal, on} from 'solid-js'
import {
  type ConversationRooms,
  conversationRooms,
} from '../../../../poffo/src/companion/conversation-rooms'

interface UseConversationRoomsProps {
  readonly character: Accessor<string>
  readonly accountScope: Accessor<string | undefined>
}

export const useConversationRooms = (props: UseConversationRoomsProps) => {
  const context = createMemo(() => {
    const scope = props.accountScope()
    const characterId = props.character()
    if (scope === undefined) {
      return undefined
    }
    return {characterId, key: `poffo-companion:last-room:${JSON.stringify([scope, characterId])}`}
  })
  const [selection, setSelection] = createSignal<{key: string; id: string}>()
  const [catalog, setCatalog] = createSignal<{key: string; value: ConversationRooms}>()
  const [pending, setPending] = createSignal<{
    context: NonNullable<ReturnType<typeof context>>
    action: 'load' | 'create'
  }>()
  const [failure, setFailure] = createSignal<{key: string; message: string}>()
  const active = createMemo(() => {
    const room = selection()
    const current = context()
    if (current === undefined) {
      return props.character()
    }
    if (room?.key === current.key) {
      return room.id
    }
    return localStorage.getItem(current.key) ?? current.characterId
  })
  const rooms = () => {
    const loaded = catalog()
    return loaded?.key === context()?.key ? loaded?.value : undefined
  }
  const busy = () => {
    const request = pending()
    return request?.context === context() ? request?.action : undefined
  }
  const error = () => {
    const problem = failure()
    return problem?.key === context()?.key ? problem?.message : undefined
  }

  const select = (id: string) => {
    const current = context()
    if (current === undefined || !rooms()?.rooms.some((room) => room.id === id)) {
      return false
    }
    localStorage.setItem(current.key, id)
    setSelection({id, key: current.key})
    return true
  }

  const request = async (action: 'load' | 'create', number?: number) => {
    const current = context()
    if (current === undefined || busy() !== undefined) {
      return undefined
    }
    const {characterId, key} = current
    const loading = {action, context: current}
    const isCurrent = () => context() === current && pending() === loading
    setPending(loading)
    setFailure(undefined)
    try {
      const operation =
        action === 'load'
          ? {action: 'rooms', characterId}
          : {action: 'write', body: {characterId, number, operation: 'create-room'}}
      const value = conversationRooms.parse(await invoke('companion_conversation', {operation}))
      if (!isCurrent()) {
        return undefined
      }
      batch(() => {
        setCatalog({key, value})
        if (!value.rooms.some((room) => room.id === active())) {
          select(characterId)
        }
      })
      return value
    } catch {
      if (isCurrent()) {
        setFailure({
          key,
          message: action === 'load' ? '대화방을 불러오지 못했어요.' : '대화방을 만들지 못했어요.',
        })
      }
      return undefined
    } finally {
      setPending((request) => (request === loading ? undefined : request))
    }
  }

  const create = async () => {
    const list = rooms()
    if (list === undefined || list.rooms.length >= list.limit) {
      return undefined
    }
    const number = list.rooms.length + 1
    const next = await request('create', number)
    return next?.rooms.find((room) => room.number === number)?.id
  }

  createEffect(
    on(context, (current) => {
      if (current !== undefined && active() !== current.characterId) {
        request('load')
      }
    }),
  )

  return {active, busy, create, error, load: () => request('load'), rooms, select}
}
