import {type Accessor, createEffect, createSignal, onCleanup, untrack} from 'solid-js'
import {chooseOpponent} from '../duel/opponent'
import {createDuel, resolvePhase} from '../duel/resolve-phase'
import {type Duel, type Phase} from '../duel/types'
import {
  inviteLink,
  resetRoom,
  roomEntry,
  RoomError,
  sendOrder,
  subscribe,
  subscribeWatch,
  takeControl,
  watchKeyFromUrl,
  watchLink,
} from '../network/client'
import {type LogRow, type RoomSnapshot, type RoomTicket} from '../network/protocol'
import {forgetTabSeat, restoreSeat} from '../network/seat-storage'
import {publicEvents} from '../network/visibility'
import {type DuelStage} from '../presentation/types'
import {type Issue} from '../tactics/execute'
import {skippedTactic, type TacticSubmission} from '../tactics/source'
import {tacticContext} from '../tactics/tactic-context'
import {type TacticExecutor} from '../tactics/types'
import {
  roomCodeFromUrl,
  type RoomConnection,
  useRoomRecovery,
  validCode,
  viewerConnection,
} from './use-room-recovery'
import {useReplay} from './use-replay'
import {useTactics} from './use-tactics'

interface UseDuelOptions {
  readonly executor: TacticExecutor
  readonly stage: Accessor<Omit<DuelStage, 'dispose'> | null>
}

const localTicket = (code: string): RoomTicket | null =>
  validCode(code) ? restoreSeat(code) : null
const formatIssue = ({editor, line, column, message}: Issue): string =>
  `${editor === 'base' ? '기본 전술 · ' : ''}${line}행 ${column}열 · ${message}`

function historyReplace(url: string): void {
  globalThis.history.replaceState(null, '', url)
}

// eslint-disable-next-line max-lines-per-function -- The phase, room subscription and playback use the same revision fence.
export function useDuel(options: UseDuelOptions) {
  const [practice, setPractice] = createSignal(false)
  const [duel, setDuel] = createSignal(createDuel())
  const tactics = useTactics()
  const [history, setHistory] = createSignal<readonly LogRow[]>([])
  const [working, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string | null>(null)
  const [code, setCode] = createSignal(roomCodeFromUrl())
  const recovery = useRoomRecovery({
    busy: working,
    code,
    onConnect: connect,
    onError: setError,
    onOpen: connectFromUrl,
  })
  const busy = () => working() || recovery.entering()
  const [seat, setSeat] = createSignal<RoomTicket | null>(null)
  const [room, setRoom] = createSignal<RoomSnapshot | null>(null)
  const [online, setOnline] = createSignal(false)
  const [cinema, setCinema] = createSignal(
    !globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [camera, setCamera] = createSignal<'arena' | 'battle'>('battle')
  const replay = useReplay({liveDuel: duel, seat, stage: options.stage})
  let unsubscribe: (() => void) | null = null
  let revision: number | null = null
  let generation = 0
  let session = 0

  const playing = () =>
    practice() || room()?.joined === true || (recovery.watch() !== null && room() !== null)
  const phase = (): Phase | null => {
    const value = duel().phase
    return value === 'ended' ? null : value
  }
  const side = () => seat()?.side ?? 'wizard'
  const waitingSeat = () =>
    validCode(code()) && seat() === null && new URLSearchParams(location.search).has('room')
  const canAct = () => {
    const topic = phase()
    if (topic === null || replay.active() || busy() || waitingSeat() || !playing()) {
      return false
    }
    const ticket = seat()
    const status = room()
    return ticket === null
      ? practice()
      : Boolean(status?.canControl && status.ready && online() && !status.submitted[ticket.side])
  }
  const casting = () =>
    phase() === 'react' && duel().casting.some((entry) => entry.source === side())

  createEffect(options.stage, (stage) => {
    if (stage) {
      const settings = untrack(() => ({
        camera: camera(),
        cinema: cinema(),
        duel: replay.duel(),
        side: side(),
      }))
      stage.setPerspective(settings.side)
      stage.setCinema(settings.cinema)
      stage.setCamera(settings.camera)
      stage.reset(settings.duel)
    }
  })

  function advance(next: Duel): void {
    tactics.editDraft(phase(), '')
    setDuel(next)
  }

  function receive(next: RoomSnapshot, token: number): void {
    if (session !== token) {
      return
    }
    const previous = room()
    recovery.update(previous, next)
    setRoom(next)
    const newMatch = previous === null || previous.match !== next.match
    if (newMatch) {
      tactics.start(next.base)
    } else if (previous.base !== next.base && (!previous.canControl || !next.canControl)) {
      tactics.editBase(next.base ?? '')
    }
    if (
      newMatch ||
      replay.active() ||
      revision === null ||
      next.revision !== revision + 1 ||
      next.last === null
    ) {
      if (revision !== next.revision) {
        generation += 1
        setBusy(false)
        setHistory(next.history)
        advance(next.duel)
        if (!replay.active()) {
          options.stage()?.reset(next.duel)
        }
      }
    } else if (next.revision !== revision) {
      setBusy(true)
      generation += 1
      const marker = generation
      const playback = options.stage()?.play(next.last) ?? Promise.resolve()
      playback.finally(() => {
        if (generation === marker && session === token) {
          setHistory(next.history)
          advance(next.duel)
          setError(null)
          setBusy(false)
        }
      })
    }
    ;({revision} = next)
  }

  function connect(connection: RoomConnection): void {
    const ticket = 'seat' in connection ? connection.seat : null
    replay.close()
    unsubscribe?.()
    session += 1
    const marker = session
    generation += 1
    revision = null
    setCode(ticket?.code ?? '')
    recovery.reset()
    setSeat(ticket)
    setPractice(false)
    setRoom(null)
    setHistory([])
    setOnline(false)
    setError(null)
    options.stage()?.setPerspective(ticket?.side ?? 'wizard')
    const update = (value: RoomSnapshot) => receive(value, marker)
    if ('watch' in connection) {
      recovery.setWatch(connection.watch)
      historyReplace(watchLink(connection.watch))
      unsubscribe = subscribeWatch(connection.watch, update, setOnline)
    } else {
      recovery.save(connection.seat)
      historyReplace(inviteLink(connection.seat.code))
      unsubscribe = subscribe(connection.seat, update, setOnline)
    }
  }

  function changeLocalView(destination: 'lobby' | 'practice'): void {
    replay.close()
    unsubscribe?.()
    unsubscribe = null
    session += 1
    generation += 1
    revision = null
    const fresh = createDuel()
    const ticket = seat()
    if (ticket) {
      forgetTabSeat(ticket)
    }
    recovery.reset()
    setRoom(null)
    setSeat(null)
    setPractice(destination === 'practice')
    setOnline(false)
    setError(null)
    setBusy(false)
    tactics.start()
    setDuel(fresh)
    setHistory([])
    setCode('')
    historyReplace(location.pathname)
    if (destination === 'practice') {
      const stage = options.stage()
      stage?.setPerspective('wizard')
      stage?.reset(fresh)
    }
  }

  async function submit(skip = false): Promise<void> {
    const active = phase()
    if (!active || !canAct()) {
      return
    }
    generation += 1
    const token = generation
    const ticket = seat()
    const submission: TacticSubmission =
      skip || casting() ? {source: ''} : {base: tactics.base(), source: tactics.draft(active)}
    setBusy(true)
    setError(null)
    try {
      if (ticket) {
        const latest = room()
        if (latest) {
          await sendOrder(ticket, latest.revision, submission)
        }
        return
      }
      const before = duel()
      const {base, source} = submission
      const command =
        base === undefined
          ? {ok: true as const, orders: [], trace: skippedTactic}
          : await options.executor.run({
              ...submission,
              context: tacticContext(before, 'wizard'),
              phase: active,
            })
      if (generation !== token) {
        return
      }
      if (!command.ok) {
        setError(formatIssue(command.issue))
        return
      }
      const result = resolvePhase(before, command.orders, chooseOpponent(before))
      if (!result.ok) {
        setError(result.message)
        return
      }
      const events = publicEvents(result.events, 'wizard')
      await options.stage()?.play({after: result.duel, before, events})
      if (generation === token) {
        setHistory((rows) => [
          ...rows,
          {
            events,
            phase: active,
            source: source.trim() ? source : (base ?? ''),
            trace: command.trace,
            turn: before.turn,
          },
        ])
        advance(result.duel)
      }
    } catch (reason) {
      if (generation !== token) {
        return
      }
      if (reason instanceof RoomError && reason.issue) {
        setError(formatIssue(reason.issue))
      } else {
        setError(reason instanceof Error ? reason.message : '주문을 처리하지 못했습니다.')
      }
    } finally {
      if (generation === token) {
        setBusy(false)
      }
    }
  }

  async function restart(): Promise<void> {
    const ticket = seat()
    if (!ticket) {
      changeLocalView('practice')
      return
    }
    try {
      await resetRoom(ticket)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '새 결투를 시작할 수 없습니다.')
    }
  }

  async function connectFromUrl(): Promise<void> {
    const watch = watchKeyFromUrl()
    if (watch !== null) {
      await recovery.observe(watch)
      return
    }
    const entered = code()
    if (validCode(entered) && recovery.playerKey() !== null) {
      await recovery.open('join')
      return
    }
    if (recovery.handoff() !== null) {
      return
    }
    const restored = localTicket(entered)
    if (restored) {
      await recovery.rejoin(restored)
      return
    }
    if (validCode(entered)) {
      const marker = session
      try {
        const entry = await roomEntry(entered)
        if (
          entry.full &&
          session === marker &&
          !busy() &&
          code() === entered &&
          recovery.playerKey() === null
        ) {
          connect(viewerConnection(entry.watchPath))
        }
      } catch (reason) {
        if (session === marker && !busy()) {
          setError(reason instanceof Error ? reason.message : '대결방을 찾을 수 없습니다.')
        }
      }
    }
  }

  onCleanup(() => {
    generation += 1
    session += 1
    unsubscribe?.()
    options.executor.dispose()
  })

  return {
    animate: (value: boolean) => {
      setCinema(value)
      options.stage()?.setCinema(value)
    },
    base: tactics.base,
    busy,
    camera,
    canAct,
    canControl: () => practice() || room()?.canControl === true,
    casting,
    cinema,
    code,
    connectionNotice: () => (room()?.joined && phase() !== null ? recovery.notice(online()) : null),
    draft: () => tactics.draft(phase()),
    duel,
    edit: (value: string) => {
      tactics.editDraft(phase(), value)
      setError(null)
    },
    editBase: (value: string) => {
      tactics.editBase(value)
      setError(null)
    },
    error,
    handoffPending: () => waitingSeat() && recovery.handoff() !== null,
    history,
    leaveRoom: () => changeLocalView('lobby'),
    online,
    phase,
    playerPending: () => waitingSeat() && recovery.playerKey() !== null,
    playing,
    recentSeats: recovery.recent,
    rejoin: recovery.rejoin,
    replay,
    restart,
    room,
    roomAction: recovery.open,
    seat,
    setCode,
    side,
    spectator: () => recovery.watch() !== null,
    startPractice: () => changeLocalView('practice'),
    submit,
    takeBrowserControl: async () => {
      const ticket = seat()
      if (ticket === null || busy()) {
        return
      }
      setBusy(true)
      setError(null)
      try {
        await takeControl(ticket)
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : '조작을 이어받을 수 없습니다.')
      } finally {
        setBusy(false)
      }
    },
    view: (value: 'arena' | 'battle') => {
      setCamera(value)
      options.stage()?.setCamera(value)
    },
    waitingSeat,
  }
}
