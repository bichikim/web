/** @vitest-environment jsdom */
import {createRoot, createSignal, flush} from 'solid-js'
import {afterEach, beforeEach, describe, expect, it, onTestFinished, vi} from 'vitest'
import {createDuel} from '../../duel/resolve-phase'
import {type Duel} from '../../duel/types'
import {claimRoom, openRoom, sendOrder, subscribe} from '../../network/client'
import {type RoomSnapshot, type RoomTicket} from '../../network/protocol'
import {type DuelStage} from '../../presentation/types'
import {type TacticExecutor} from '../../tactics/types'
import {useDuel} from '../use-duel'

vi.mock('../../network/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../network/client')>()),
  claimRoom: vi.fn(),
  openRoom: vi.fn(),
  sendOrder: vi.fn(),
  subscribe: vi.fn(),
}))

const spell = "cast('fire-bolt','enemy')"
const ticket: RoomTicket = {code: 'ABCDEF', side: 'wizard', token: 'a'.repeat(32)}

function setupDuel() {
  const executor = {dispose: vi.fn(), run: vi.fn<TacticExecutor['run']>()}
  const stage = {
    dispose: vi.fn(),
    play: vi.fn<DuelStage['play']>().mockResolvedValue(undefined),
    reset: vi.fn(),
    setCamera: vi.fn(),
    setCinema: vi.fn(),
    setPerspective: vi.fn(),
  }
  const [mountedStage, setStage] = createSignal<DuelStage | null>(null)
  const game = createRoot((dispose) => {
    onTestFinished(() => {
      dispose()
    })
    return useDuel({executor, stage: mountedStage})
  })
  flush()
  return {executor, game, setStage, stage}
}

describe('useDuel', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.stubGlobal('matchMedia', () => ({matches: false}))
  })

  afterEach(() => {
    globalThis.history.replaceState(null, '', '/')
    vi.resetAllMocks()
    vi.unstubAllGlobals()
  })

  it('should keep practice on the current phase until its order has played', async () => {
    const {executor, game, setStage, stage} = setupDuel()
    const playback = Promise.withResolvers<void>()
    const started = Promise.withResolvers<void>()
    const trace = {conditions: [], mode: 'phase', omitted: 0, orderCount: 1} as const
    executor.run.mockResolvedValue({ok: true, orders: [{args: ['enemy'], id: 'fire-bolt'}], trace})
    stage.play.mockImplementation(() => {
      started.resolve()
      return playback.promise
    })
    game.startPractice()
    game.view('arena')
    setStage(stage)
    flush()
    const before = game.duel()
    expect(stage.setCamera).toHaveBeenCalledWith('arena')
    expect(stage.reset).toHaveBeenCalledWith(before)

    game.edit(spell)
    flush()
    const submitted = game.submit()
    await started.promise
    flush()
    expect(executor.run).toHaveBeenCalledWith(
      expect.objectContaining({phase: 'main', source: spell}),
    )
    expect(game.phase()).toBe('main')
    expect(game.canAct()).toBe(false)
    expect(game.history()).toEqual([])

    playback.resolve()
    await submitted
    flush()
    expect(game.phase()).toBe('react')
    expect(game.history()[0]).toMatchObject({phase: 'main', source: spell, trace})
  })

  it('should preserve the draft and allow a retry if the execution service fails', async () => {
    const {executor, game, stage} = setupDuel()
    executor.run.mockRejectedValue(new Error('전술 실행기가 종료되었습니다.'))
    game.startPractice()
    flush()
    game.edit(spell)
    flush()

    await game.submit()
    flush()
    expect(game.error()).toBe('전술 실행기가 종료되었습니다.')
    expect(game.draft()).toBe(spell)
    expect(game.canAct()).toBe(true)
    expect(stage.play).not.toHaveBeenCalled()
  })

  it('should use the room revision and ignore late playback and snapshots after leaving', async () => {
    const {executor, game, setStage, stage} = setupDuel()
    const playback = Promise.withResolvers<void>()
    const unsubscribe = vi.fn()
    stage.play.mockReturnValue(playback.promise)
    vi.mocked(openRoom).mockResolvedValue(ticket)
    vi.mocked(subscribe).mockReturnValue(unsubscribe)
    await game.roomAction('create')

    const [, receive, setOnline] = vi.mocked(subscribe).mock.calls[0]
    const before = createDuel()
    const initial: RoomSnapshot = {
      canControl: true,
      code: ticket.code,
      connected: {opponent: true, wizard: true},
      duel: before,
      hasReplay: false,
      history: [],
      joined: true,
      last: null,
      match: 1,
      ready: true,
      revision: 0,
      side: ticket.side,
      submitted: {opponent: false, wizard: false},
    }
    setOnline(true)
    receive(initial)
    setStage(stage)
    flush()
    game.edit(spell)
    flush()
    await game.submit()
    expect(sendOrder).toHaveBeenCalledWith(ticket, initial.revision, {base: '', source: spell})
    expect(executor.run).not.toHaveBeenCalled()

    const after: Duel = {...before, phase: 'react'}
    const packet = {after, before, events: []}
    const resolved: RoomSnapshot = {...initial, duel: after, last: packet, revision: 1}
    receive(resolved)
    flush()
    expect(stage.play).toHaveBeenCalledWith(packet)
    expect(game.busy()).toBe(true)
    globalThis.history.replaceState(null, '', '/?room=ABCDEF#player=new-invite')
    globalThis.dispatchEvent(new HashChangeEvent('hashchange'))
    await Promise.resolve()
    expect(claimRoom).not.toHaveBeenCalled()
    expect(unsubscribe).not.toHaveBeenCalled()
    game.leaveRoom()
    playback.resolve()
    receive(resolved)
    await playback.promise
    flush()

    expect(unsubscribe).toHaveBeenCalledOnce()
    expect(game.playing()).toBe(false)
    expect(game.room()).toBeNull()
    expect(game.phase()).toBe('main')
    expect(game.history()).toEqual([])
  })
})
