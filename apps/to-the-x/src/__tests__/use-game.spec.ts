/** @vitest-environment jsdom */
import {createRoot, flush} from 'solid-js'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {createGame} from '../game/create'
import type {JourneyReply, JourneyStart} from '../game/journey-contract'
import {encodeSave} from '../game/save'
import {useGame} from '../use-game'

const options: JourneyStart = {cause: 'flare', galaxy: 'spiral', seed: 731, startSystem: 'single'}
const initial = createGame(options)
const response = (token?: string) =>
  Response.json({
    snapshot: {
      clock: {
        cruise: {},
        dayMinutes: 1,
        developmentSpeed: false,
        monthAt: 1_800_000,
        serverNow: 0,
        workAt: null,
      },
      revision: 0,
      state: initial,
    },
    token,
  } satisfies JourneyReply)
const setup = () => {
  const controller = createRoot((dispose) => ({dispose, game: useGame()}))
  flush()
  return controller
}
afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})
describe('useGame', () => {
  it('should admit only one start or restore before the pending state becomes visible', async () => {
    const creation = Promise.withResolvers<Response>()
    const post = vi.fn(() => creation.promise)
    vi.stubGlobal('fetch', (_path: string, request: RequestInit) =>
      request.method === 'POST' ? post() : new Promise<Response>(() => {}),
    )
    const {dispose, game} = setup()
    try {
      const creating = game.start(options)
      const overlapping = game.restore(encodeSave(initial))
      expect(post).toHaveBeenCalledTimes(1)
      creation.resolve(response('test-journey'))
      await Promise.all([creating, overlapping])
      expect(game.state()?.seed).toBe(options.seed)
    } finally {
      dispose()
    }
  })

  it('should admit only one command while its previous request is pending', async () => {
    const mutation = Promise.withResolvers<Response>()
    const post = vi.fn(() => mutation.promise)
    vi.stubGlobal('fetch', (_path: string, request: RequestInit) => {
      if (request.method !== 'POST') {
        return new Promise<Response>(() => {})
      }
      return request.headers && 'Authorization' in request.headers
        ? post()
        : Promise.resolve(response('test-journey'))
    })
    const {dispose, game} = setup()
    try {
      await game.start(options)
      const pausing = game.setPaused(true)
      const overlapping = game.setDayMinutes(10)
      expect(post).toHaveBeenCalledTimes(1)
      mutation.resolve(response())
      await expect(pausing).resolves.toBe(true)
      await expect(overlapping).resolves.toBe(false)
    } finally {
      dispose()
    }
  })

  it('should cancel a pending start on disposal and leave the stored journey untouched', async () => {
    const creation = Promise.withResolvers<Response>()
    const fetchJourney = vi.fn((_path: string, request: RequestInit) =>
      request.method === 'POST' ? creation.promise : new Promise<Response>(() => {}),
    )
    vi.stubGlobal('fetch', fetchJourney)
    const {dispose, game} = setup()
    const creating = game.start(options)
    dispose()
    creation.resolve(response('disposed-journey'))
    await creating
    expect(localStorage.getItem('to-the-x:journey')).toBeNull()
    expect(fetchJourney).toHaveBeenCalledTimes(1)
    expect(fetchJourney.mock.calls[0][1].signal?.aborted).toBe(true)
  })
})
