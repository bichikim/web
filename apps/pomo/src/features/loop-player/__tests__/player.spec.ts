import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {createLoopPlayer} from '../player'

const media: Media[] = []
const gains: ReturnType<typeof gain>[] = []
let deferContextResume = false
let releaseContextResume: (() => void) | undefined

function gain() {
  return {
    connect: vi.fn(),
    disconnect: vi.fn(),
    gain: {
      cancelScheduledValues: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      setValueAtTime: vi.fn(),
      value: 1,
    },
  }
}
class Media {
  crossOrigin = ''
  duration = 120
  currentTime = 0
  paused = true
  preload = ''
  src = ''
  ontimeupdate: (() => void) | null = null
  onended: (() => void) | null = null
  onerror: (() => void) | null = null
  onloadedmetadata: (() => void) | null = null
  constructor() {
    media.push(this)
  }
  play = vi.fn(async () => {
    this.paused = false
  })
  pause = vi.fn(() => {
    this.paused = true
  })
  removeAttribute = vi.fn()
  load = vi.fn()
}
const close = vi.fn(async () => {})
beforeEach(() => {
  vi.useFakeTimers()
  media.length = 0
  gains.length = 0
  const resumeGate = Promise.withResolvers<void>()
  releaseContextResume = resumeGate.resolve
  vi.stubGlobal('Audio', Media)
  vi.stubGlobal(
    'AudioContext',
    class {
      currentTime = 10
      destination = {}
      resume = vi.fn(async () => {
        if (deferContextResume) {
          await resumeGate.promise
        }
      })
      close = close
      createGain() {
        const node = gain()
        gains.push(node)
        return node
      }
      createMediaElementSource() {
        return {connect: vi.fn()}
      }
    },
  )
})
afterEach(() => {
  deferContextResume = false
  releaseContextResume = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('should time out both metadata loads once, 30 seconds after the player starts loading', async () => {
  const status = vi.fn()
  const ready = vi.fn()
  const player = createLoopPlayer('blob:audio', status, ready)
  media[1].duration = Number.NaN
  media[0].onloadedmetadata?.()

  expect(vi.getTimerCount()).toBe(1)
  await vi.advanceTimersByTimeAsync(29_999)
  expect(status).not.toHaveBeenCalled()
  expect(ready).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)

  expect(status).toHaveBeenCalledExactlyOnceWith(expect.any(String), false)
  expect(close).toHaveBeenCalledOnce()
  expect(media.every((element) => element.removeAttribute.mock.calls.length === 1)).toBe(true)
  media[1].duration = 120
  media[1].onloadedmetadata?.()
  media[1].onerror?.()
  expect(ready).not.toHaveBeenCalled()
  expect(status).toHaveBeenCalledOnce()
  await player.close()
})

it('should cancel the deadline and report readiness once after both metadata events', async () => {
  const ready = vi.fn()
  const status = vi.fn()
  const player = createLoopPlayer('blob:audio', status, ready)

  media[0].onloadedmetadata?.()
  media[0].onloadedmetadata?.()
  expect(ready).not.toHaveBeenCalled()
  media[1].onloadedmetadata?.()
  media[1].onloadedmetadata?.()
  expect(ready).toHaveBeenCalledExactlyOnceWith(120)
  expect(vi.getTimerCount()).toBe(0)

  await vi.advanceTimersByTimeAsync(30_000)
  expect(status).not.toHaveBeenCalled()
  await player.close()
})

it.each(['media error', 'close'])('should cancel the metadata deadline on %s', async (reason) => {
  const status = vi.fn()
  const player = createLoopPlayer('blob:audio', status, vi.fn())
  if (reason === 'media error') {
    media[0].onerror?.()
  } else {
    await player.close()
  }
  expect(vi.getTimerCount()).toBe(0)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(status).toHaveBeenCalledTimes(reason === 'media error' ? 1 : 0)
  await player.close()
})

it('should request media playback before awaiting an audio-context resume', async () => {
  deferContextResume = true
  const player = createLoopPlayer('blob:audio', vi.fn(), vi.fn())

  const playRequest = player.play()
  await Promise.resolve()

  expect(media[0].play).toHaveBeenCalledOnce()

  releaseContextResume?.()
  await expect(playRequest).resolves.toBe(true)
  await player.close()
})

it.each(['resolve', 'reject'] as const)(
  'should report a pending play cancelled by seek when its media promise later %s',
  async (outcome) => {
    const status = vi.fn()
    const player = createLoopPlayer('blob:audio', status, vi.fn())
    const pending = Promise.withResolvers<void>()
    media[0].play.mockImplementationOnce(() => pending.promise)
    const starting = player.play()
    await Promise.resolve()

    await player.seek(42)
    if (outcome === 'resolve') {
      pending.resolve()
    } else {
      pending.reject(new DOMException('play interrupted', 'AbortError'))
    }

    await expect(starting).resolves.toBe(false)
    expect(media[0].currentTime).toBe(42)
    expect(media[0].paused).toBe(true)
    expect(status).not.toHaveBeenCalled()
    await player.close()
  },
)

it('should report a media error before resolving its invalidated pending play as cancelled', async () => {
  const status = vi.fn()
  const player = createLoopPlayer('blob:audio', status, vi.fn())
  const pending = Promise.withResolvers<void>()
  media[0].play.mockImplementationOnce(() => pending.promise)

  const starting = player.play()
  await Promise.resolve()
  media[0].onerror?.()
  expect(status).toHaveBeenLastCalledWith('이 오디오 파일을 재생할 수 없습니다.', false)

  pending.reject(new DOMException('media error interrupted play', 'NotSupportedError'))
  await expect(starting).resolves.toBe(false)
  expect(status).toHaveBeenLastCalledWith('이 오디오 파일을 재생할 수 없습니다.', false)
  await player.close()
})

it('should start the next copy at zero and crossfade both gains over four seconds', async () => {
  const status = vi.fn()
  const player = createLoopPlayer('blob:audio', status, vi.fn())
  expect(media.every((item) => item.crossOrigin === 'anonymous')).toBe(true)
  expect(media.every((item) => item.src === 'blob:audio')).toBe(true)
  await player.play()
  media[0].currentTime = 116
  media[0].ontimeupdate?.()
  await Promise.resolve()
  expect(media[1].play).toHaveBeenCalledOnce()
  expect(media[1].currentTime).toBe(0)
  expect(gains[0].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 14)
  expect(gains[1].gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, 14)
  media[0].paused = true
  media[0].onended?.()
  await Promise.resolve()
  media[1].currentTime = 116
  media[1].ontimeupdate?.()
  await Promise.resolve()
  expect(media[0].play).toHaveBeenCalledTimes(2)
  await player.close()
})
it('should apply a master volume without changing the crossfade gains', async () => {
  const player = createLoopPlayer('blob:audio', vi.fn(), vi.fn())

  player.setVolume(0.35)

  expect(gains[0].gain.value).toBe(1)
  expect(gains[1].gain.value).toBe(1)
  expect(gains[2].gain.setValueAtTime).toHaveBeenCalledWith(0.35, 10)
  await player.close()
})
it('should preview immediately before the connection and stop all scheduled work', async () => {
  const player = createLoopPlayer('blob:audio', vi.fn(), vi.fn())
  await player.play(8, true)
  expect(media[0].currentTime).toBe(111)
  player.stop()
  await vi.advanceTimersByTimeAsync(1000)
  expect(media.every((item) => item.paused)).toBe(true)
  expect(media[1].play).not.toHaveBeenCalled()
  await player.close()
  expect(close).toHaveBeenCalledOnce()
})
it.each([0, -1, 61, NaN, Infinity])('should reject invalid connection %s', async (seconds) => {
  const player = createLoopPlayer('blob:audio', vi.fn(), vi.fn())
  await expect(player.play(seconds)).rejects.toThrow()
  expect(media[0].play).not.toHaveBeenCalled()
  await player.close()
})
it('should stop both copies and report a rejected connection playback', async () => {
  const status = vi.fn()
  const player = createLoopPlayer('blob:audio', status, vi.fn())
  await player.play()
  media[1].play.mockRejectedValueOnce(new Error('blocked'))
  media[0].currentTime = 116
  media[0].ontimeupdate?.()
  await Promise.resolve()
  expect(status).toHaveBeenLastCalledWith('blocked', false)
  expect(media.every((item) => item.paused)).toBe(true)
  await player.close()
})

it('should seek during crossfade, cancel both ramps and resume only at the selected position', async () => {
  const position = vi.fn()
  const player = createLoopPlayer('blob:audio', vi.fn(), vi.fn(), position)
  await player.play()
  media[0].currentTime = 116
  media[0].ontimeupdate?.()
  await Promise.resolve()
  await expect(player.seek(60)).resolves.toBe(true)
  expect(media[0].currentTime).toBe(60)
  expect(media[0].paused).toBe(false)
  expect(media[1].paused).toBe(true)
  expect(position).toHaveBeenLastCalledWith(60)
  await player.close()
})
it('should seek while stopped without autoplay and wrap an end-position seek to zero', async () => {
  const position = vi.fn()
  const player = createLoopPlayer('blob:audio', vi.fn(), vi.fn(), position)
  await expect(player.seek(42)).resolves.toBe(false)
  expect(media[0].play).not.toHaveBeenCalled()
  expect(position).toHaveBeenLastCalledWith(42)
  await player.play(4, false, 42)
  expect(media[0].currentTime).toBe(42)
  await expect(player.seek(120)).resolves.toBe(true)
  expect(media[0].currentTime).toBe(0)
  await expect(player.seek(NaN)).rejects.toThrow()
  await expect(player.seek(121)).rejects.toThrow()
  await player.close()
})

it('should use time updates without timers after loading and ignore inactive or early updates', async () => {
  const player = createLoopPlayer('blob:audio', vi.fn(), vi.fn())
  media[0].onloadedmetadata?.()
  media[1].onloadedmetadata?.()
  await player.play()
  expect(vi.getTimerCount()).toBe(0)
  media[1].currentTime = 119
  media[1].ontimeupdate?.()
  media[0].currentTime = 115
  media[0].ontimeupdate?.()
  expect(media[1].play).not.toHaveBeenCalled()
  media[0].currentTime = 116
  media[0].ontimeupdate?.()
  media[0].ontimeupdate?.()
  await Promise.resolve()
  expect(media[1].play).toHaveBeenCalledOnce()
  await player.close()
  expect(media.every((item) => item.ontimeupdate === null)).toBe(true)
})

it('should ignore time updates and ended events after stopping', async () => {
  const status = vi.fn()
  const player = createLoopPlayer('blob:audio', status, vi.fn())
  await player.play()
  player.stop()
  status.mockClear()
  media[0].currentTime = 120
  media[0].ontimeupdate?.()
  media[0].onended?.()
  await Promise.resolve()
  expect(media[1].play).not.toHaveBeenCalled()
  expect(status).not.toHaveBeenCalled()
  await player.close()
})

it('should continue a short connection when time updates miss its transition window', async () => {
  const status = vi.fn()
  const player = createLoopPlayer('blob:audio', status, vi.fn())
  await player.play(0.1)
  media[0].currentTime = 119.75
  media[0].ontimeupdate?.()
  expect(media[1].play).not.toHaveBeenCalled()
  media[0].currentTime = 120
  media[0].paused = true
  media[0].onended?.()
  await Promise.resolve()
  await Promise.resolve()
  expect(media[0].play).toHaveBeenCalledTimes(2)
  expect(status).toHaveBeenLastCalledWith('루프 재생 중', true)
  await player.close()
})

it('should wait for pending handoff and ignore it after stop', async () => {
  const status = vi.fn()
  const player = createLoopPlayer('blob:audio', status, vi.fn())
  await player.play()
  const pending = Promise.withResolvers<void>()
  media[1].play.mockReturnValueOnce(pending.promise)
  media[0].currentTime = 116
  media[0].ontimeupdate?.()
  media[0].paused = true
  media[0].onended?.()
  player.stop()
  status.mockClear()
  pending.resolve()
  await Promise.resolve()
  await Promise.resolve()
  expect(status).not.toHaveBeenCalled()
  await player.close()
})

it('should ignore a pending transition completion after stop', async () => {
  const status = vi.fn()
  const player = createLoopPlayer('blob:audio', status, vi.fn())
  await player.play()
  const pending = Promise.withResolvers<void>()
  media[1].play.mockReturnValueOnce(pending.promise)
  media[0].currentTime = 116
  media[0].ontimeupdate?.()
  player.stop()
  status.mockClear()
  pending.resolve()
  await Promise.resolve()
  expect(status).not.toHaveBeenCalled()
  expect(gains[1].gain.linearRampToValueAtTime).not.toHaveBeenCalled()
  await player.close()
})
