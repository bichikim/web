/** @vitest-environment node */
import {createRoot} from 'solid-js'
import {afterEach, expect, it, vi} from 'vitest'
import {createLoopPlayer, type LoopPlayback} from 'src/features/loop-player/player'
import {useLoopPlayer} from 'src/features/loop-player/use-loop-player'

vi.mock('src/features/loop-player/player', () => ({createLoopPlayer: vi.fn()}))

const createPlayback = (play: LoopPlayback['play']): LoopPlayback => ({
  close: vi.fn(async () => undefined),
  play,
  seek: vi.fn(async () => false),
  setVolume: vi.fn(),
  stop: vi.fn(),
})

afterEach(() => {
  vi.restoreAllMocks()
})

it('clears stale loop status when a superseded play() resolves false', async () => {
  let playCalls = 0
  let onStatus: ((message: string, playing: boolean) => void) | undefined

  const playImpl: LoopPlayback['play'] = vi.fn(async () => {
    playCalls += 1
    if (playCalls === 1) {
      onStatus?.('루프 재생 중', true)
      return true
    }
    return false
  })

  vi.mocked(createLoopPlayer).mockImplementation((_url, status) => {
    onStatus = status
    return createPlayback(playImpl)
  })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:loop')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)

  const root = createRoot((dispose) => ({dispose, player: useLoopPlayer()}))

  root.player.select({} as File)
  await root.player.play(false)
  expect(root.player.playing()).toBe(true)
  expect(root.player.status()).toBe('루프 재생 중')

  await root.player.play(false)
  expect(root.player.playing()).toBe(false)
  expect(root.player.status()).not.toBe('루프 재생 중')

  root.dispose()
})