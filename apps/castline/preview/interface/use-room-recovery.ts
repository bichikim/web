import {type Accessor, createSignal, onCleanup, onSettled} from 'solid-js'
import {otherSide} from '../duel/board'
import {
  checkSeat,
  checkWatch,
  claimRoom,
  joinRoom,
  openRoom,
  resumeRoom,
  roomEntry,
  RoomError,
} from '../network/client'
import {type RoomSnapshot, type RoomTicket} from '../network/protocol'
import {forgetSeat, recentSeats, saveSeat} from '../network/seat-storage'

type Presence = 'waiting' | 'here' | 'away' | 'back'
type RoomAction = 'create' | 'join' | 'watch'
export type RoomConnection = {seat: RoomTicket} | {watch: string}
const roomFullStatus = 409
export const validCode = (code: string): boolean => /^[A-Z2-9]{6}$/u.test(code)
export const roomCodeFromUrl = (): string =>
  new URLSearchParams(globalThis.location.search).get('room')?.toUpperCase() ?? ''
const handoffFromUrl = (): string | null =>
  new URLSearchParams(globalThis.location.hash.slice(1)).get('play')
const playerFromUrl = (): string | null =>
  new URLSearchParams(globalThis.location.hash.slice(1)).get('player')

const messages: Readonly<Record<Presence, string | null>> = {
  away: '상대가 연결을 끊었습니다. 복귀를 기다리는 중입니다.',
  back: '상대가 결투에 복귀했습니다.',
  here: null,
  waiting: '상대가 접속하는 중입니다.',
}

export function viewerConnection(path: string): RoomConnection {
  const key = new URL(path, location.origin).searchParams.get('watch')
  if (key === null) {
    throw new RoomError('관전 링크를 확인하세요.')
  }
  return {watch: key}
}

async function joinConnection(
  code: string,
  playerKey: string | null,
  handoff: string | null,
): Promise<RoomConnection> {
  if (playerKey !== null) {
    return {seat: await claimRoom(code, playerKey)}
  }
  if (handoff !== null) {
    return {seat: await resumeRoom(code, handoff)}
  }
  try {
    return {seat: await joinRoom(code)}
  } catch (reason) {
    if (reason instanceof RoomError && reason.status === roomFullStatus) {
      return viewerConnection((await roomEntry(code)).watchPath)
    }
    throw reason
  }
}

async function resolveConnection(
  action: RoomAction,
  code: string,
  playerKey: string | null,
  handoff: string | null,
): Promise<RoomConnection> {
  switch (action) {
    case 'create':
      return {seat: await openRoom()}
    case 'join':
      return joinConnection(code, playerKey, handoff)
    case 'watch':
      return viewerConnection((await roomEntry(code)).watchPath)
  }
}

interface UseRoomRecoveryOptions {
  readonly busy: Accessor<boolean>
  readonly code: Accessor<string>
  readonly onConnect: (connection: RoomConnection) => void
  readonly onError: (message: string | null) => void
  readonly onOpen: () => void
}

export function useRoomRecovery(options: UseRoomRecoveryOptions) {
  const [recent, setRecent] = createSignal(recentSeats())
  const [presence, setPresence] = createSignal<Presence>('waiting')
  const [handoff, setHandoff] = createSignal(handoffFromUrl())
  const [playerKey, setPlayerKey] = createSignal(playerFromUrl())
  const [watch, setWatch] = createSignal<string | null>(null)
  const [entering, setEntering] = createSignal(false)
  let entryVersion = 0

  async function enter(resolve: () => Promise<RoomConnection>, fallback: string): Promise<void> {
    entryVersion += 1
    const version = entryVersion
    setEntering(true)
    options.onError(null)
    try {
      const connection = await resolve()
      if (version === entryVersion) {
        options.onConnect(connection)
      }
    } catch (reason) {
      if (version === entryVersion) {
        options.onError(reason instanceof Error ? reason.message : fallback)
      }
    } finally {
      if (version === entryVersion) {
        setEntering(false)
      }
    }
  }

  async function open(action: RoomAction, linkKey?: string): Promise<void> {
    if (linkKey === undefined && (entering() || options.busy())) {
      return
    }
    const key = linkKey ?? playerKey()
    const code = (action === 'join' && key !== null ? roomCodeFromUrl() : options.code())
      .trim()
      .toUpperCase()
    if (action !== 'create' && !validCode(code)) {
      options.onError('초대 코드 여섯 자리를 입력하세요.')
      return
    }
    return enter(() => resolveConnection(action, code, key, handoff()), '대결방을 열 수 없습니다.')
  }

  async function rejoin(seat: RoomTicket): Promise<void> {
    if (entering() || options.busy()) {
      return
    }
    return enter(async () => {
      if (await checkSeat(seat)) {
        return {seat}
      }
      forgetSeat(seat)
      setRecent(recentSeats())
      throw new RoomError('이전 대결방을 찾을 수 없습니다. 새 방을 열어 주세요.')
    }, '대결방에 다시 연결할 수 없습니다.')
  }

  onSettled(() => {
    const syncLinks = () => {
      const key = playerFromUrl()
      const changed = key !== null && key !== playerKey()
      setHandoff(handoffFromUrl())
      setPlayerKey(key)
      if (changed) {
        open('join', key)
      }
    }
    globalThis.addEventListener('hashchange', syncLinks)
    options.onOpen()
    return () => globalThis.removeEventListener('hashchange', syncLinks)
  })
  onCleanup(() => {
    entryVersion += 1
  })

  return {
    entering,
    handoff,
    notice: (online: boolean) =>
      online ? messages[presence()] : '연결이 끊겼습니다. 다시 연결하는 중입니다.',
    observe: (watch: string) =>
      enter(async () => {
        await checkWatch(watch)
        return {watch}
      }, '관전 링크를 확인하세요.'),
    open,
    playerKey,
    recent,
    rejoin,
    reset: () => {
      entryVersion += 1
      setEntering(false)
      setPresence('waiting')
      setHandoff(null)
      setPlayerKey(null)
      setWatch(null)
    },
    save: (seat: RoomTicket) => {
      saveSeat(seat)
      setRecent(recentSeats())
    },
    setWatch,
    update: (previous: RoomSnapshot | null, next: RoomSnapshot) => {
      const connected = next.connected[otherSide(next.side)]
      setPresence((current) => {
        if (!connected) {
          return current === 'waiting' && next.revision === 0 ? 'waiting' : 'away'
        }
        return current === 'away' || (current === 'back' && previous?.revision === next.revision)
          ? 'back'
          : 'here'
      })
    },
    watch,
  }
}
