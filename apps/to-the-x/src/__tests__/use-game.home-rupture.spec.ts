/** @vitest-environment jsdom */
import {waitFor} from '@solidjs/testing-library'
import {createRoot, flush} from 'solid-js'
import {afterEach, expect, it, vi} from 'vitest'
import {advanceTurn, createGame} from '../game/engine'
import {encodeSave} from '../game/save'
import {useGame} from '../use-game'
import {mockJourneyFetch} from './journey-fetch'

const initial = createGame({cause: 'flare', seed: 731})
const beforeDeadline = {...initial, turn: initial.homeDeadline - 1}
afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

it('requests rupture after the server reports the home catastrophe', async () => {
  const change = mockJourneyFetch()
  const {dispose, game} = createRoot((dispose) => ({dispose, game: useGame()}))
  try {
    await game.restore(encodeSave(beforeDeadline))
    const deadline = advanceTurn(beforeDeadline)
    change(deadline)
    await waitFor(() => expect(game.state()?.turn).toBe(initial.homeDeadline))
    expect(game.homeRupture()).toBe(false)
    change(advanceTurn(deadline))
    await waitFor(() => expect(game.homeRupture()).toBe(true))
    expect(game.state()?.phase).toBe('lost')
    game.finishHomeRupture()
    flush()
    expect(game.homeRupture()).toBe(false)
    await game.restore(encodeSave(game.state()!))
    expect(game.homeRupture()).toBe(false)
  } finally {
    dispose()
  }
})
