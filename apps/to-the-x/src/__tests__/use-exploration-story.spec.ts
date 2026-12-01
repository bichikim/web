/** @vitest-environment jsdom */
import {afterEach, describe, expect, it, vi} from 'vitest'
import {createRoot} from 'solid-js'
import {waitFor} from '@solidjs/testing-library'
import {mockJourneyFetch} from './journey-fetch'
import {useGame} from '../use-game'
import {useExplorationStory} from '../use-exploration-story'
import {requestExplorationStory} from '../request-exploration-story'
import {encodeSave} from '../game/save'
import {explorationFixture} from '../game/__tests__/fixtures/exploration'
vi.mock('../request-exploration-story', () => ({requestExplorationStory: vi.fn()}))
let dispose: (() => void) | undefined
const mount = () => {
  mockJourneyFetch()
  const fixture = explorationFixture()
  localStorage.setItem('to-the-x:auto:v1', encodeSave(fixture.state))
  const controls = createRoot((cleanup) => {
    dispose = cleanup
    const game = useGame()
    return {game, generation: useExplorationStory(game)}
  })
  return {...fixture, ...controls}
}
afterEach(() => {
  dispose?.()
  localStorage.clear()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})
describe('useExplorationStory', () => {
  it('should generate once, autosave the raw story and not regenerate it after restore', async () => {
    const fixture = explorationFixture()
    vi.mocked(requestExplorationStory).mockResolvedValue({
      model: 'gpt-6-luna',
      ok: true,
      story: fixture.story,
    })
    const {game} = mount()
    await waitFor(() => expect(game.state()?.explorations?.[0].state.kind).toBe('ready'))
    const saved = encodeSave(game.state()!)
    await game.restore(saved)
    expect(game.state()?.explorations?.[0].state).toEqual({kind: 'ready', story: fixture.story})
    expect(requestExplorationStory).toHaveBeenCalledTimes(1)
  })
  it('should leave a failed event pending without automatically retrying generation', async () => {
    vi.mocked(requestExplorationStory).mockResolvedValue({code: 'output', ok: false})
    const {game, generation} = mount()
    await waitFor(() => expect(generation.failed()).toBe(true))
    game.queue({policy: 'maintain', type: 'birth'})
    expect(requestExplorationStory).toHaveBeenCalledTimes(1)
    expect(game.state()?.explorations?.[0].state.kind).toBe('pending')
  })
})

it('should submit the generated story after an outstanding player command without generating again', async () => {
  const {story} = explorationFixture()
  const result = Promise.withResolvers<Awaited<ReturnType<typeof requestExplorationStory>>>()
  vi.mocked(requestExplorationStory).mockReturnValueOnce(result.promise)
  const {game, generation} = mount()
  await waitFor(() => expect(requestExplorationStory).toHaveBeenCalledTimes(1))

  const request = globalThis.fetch
  const release = Promise.withResolvers<void>()
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (init?.body !== undefined && JSON.parse(String(init.body)).action?.kind === 'order') {
      await release.promise
    }
    return request(path, init)
  })
  const command = game.queue({policy: 'maintain', type: 'birth'})
  await waitFor(() => expect(game.busy()).toBe(true))
  result.resolve({model: 'gpt-6-luna', ok: true, story})
  await result.promise
  await Promise.resolve()
  expect(game.state()?.explorations?.[0].state.kind).toBe('pending')
  release.resolve()
  await command

  await waitFor(() => expect(game.state()?.explorations?.[0].state).toEqual({kind: 'ready', story}))
  expect(generation.failed()).toBe(false)
  expect(requestExplorationStory).toHaveBeenCalledTimes(1)
})
