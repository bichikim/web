/** @vitest-environment jsdom */

import {PreferenceProvider} from 'src/hooks/use-preference'
import {createSignal} from 'solid-js'
import {cleanup, render} from '@solidjs/testing-library'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'

import * as focusRoomAudio from '../../../features/focus-room-audio'
import type {PPlaybackState, PTrack} from '../../../features/focus-room-audio'
import {type PlayerController, usePlayerController} from '../use-player-controller'

vi.mock('@apps-in-toss/web-framework', () => ({
  Storage: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('../../../features/focus-room-audio', async () => {
  const actual = await vi.importActual<typeof import('../../../features/focus-room-audio')>(
    '../../../features/focus-room-audio',
  )

  return {
    ...actual,
    usePAudioVisualizer: vi.fn(() => ({
      levels: vi.fn(() => []),
      setOutputGain: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    })),
  }
})

const PLAYBACK_STORAGE_KEY = 'pomo:focus-room-playback:v1'
const PLAYLIST_STORAGE_KEY = 'pomo:focus-room-playlist:v1'
const TRACK = {
  artist: 'Artist',
  durationSeconds: 120,
  id: 'track-1',
  source: '/track-1.mp3',
  title: 'Track 1',
} as const satisfies PTrack
const NEXT_TRACK = {
  ...TRACK,
  id: 'track-2',
  source: '/track-2.mp3',
  title: 'Track 2',
} as const satisfies PTrack
const THIRD_TRACK = {
  ...TRACK,
  id: 'track-3',
  source: '/track-3.mp3',
  title: 'Track 3',
} as const satisfies PTrack
const FOURTH_TRACK = {
  ...TRACK,
  id: 'track-4',
  source: '/track-4.mp3',
  title: 'Track 4',
} as const satisfies PTrack

it.each([
  {shuffle: false, track: TRACK},
  {shuffle: true, track: NEXT_TRACK},
])(
  'should honor persisted shuffle=$shuffle when no playback is saved',
  async ({shuffle, track}) => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    localStorage.setItem('pomo:music-shuffle:v1', JSON.stringify(shuffle))
    const {controller} = renderControlledController([TRACK, NEXT_TRACK, THIRD_TRACK])

    await vi.waitFor(() => expect(controller.shuffleEnabled()).toBe(shuffle))
    await vi.waitFor(() => expect(controller.currentTrack()).toBe(track))
  },
)

const readStoredPlayback = () =>
  JSON.parse(localStorage.getItem(PLAYBACK_STORAGE_KEY) ?? 'null') as {
    readonly isPlaying: boolean
    readonly positionSeconds: number
    readonly trackId: string
    readonly trackIndex?: number
  } | null

const renderController = (tracks: readonly PTrack[] | null = [TRACK]) => {
  const [element, setElement] = createSignal<HTMLAudioElement>()
  let controller: PlayerController | undefined
  render(
    () => {
      controller = usePlayerController({element, tracks: tracks ?? undefined})
      return null
    },
    {wrapper: PreferenceProvider},
  )

  const audio = document.createElement('audio')
  vi.spyOn(audio, 'load').mockImplementation(() => undefined)
  vi.spyOn(audio, 'play').mockResolvedValue()
  vi.spyOn(audio, 'pause').mockImplementation(() => undefined)
  setElement(audio)

  if (controller === undefined) {
    throw new Error('Missing player controller')
  }

  return {audio, controller}
}

const renderControlledController = (
  initialTracks: readonly PTrack[] = [TRACK],
  onTrackChange?: (track: PTrack | null) => void,
) => {
  const [tracks, setTracks] = createSignal<readonly PTrack[]>(initialTracks)
  const [element, setElement] = createSignal<HTMLAudioElement>()
  let controller: PlayerController | undefined
  const ControllerHarness = (props: Parameters<typeof usePlayerController>[0]) => {
    controller = usePlayerController(props)
    return null
  }
  render(
    () => <ControllerHarness element={element} onTrackChange={onTrackChange} tracks={tracks()} />,
    {
      wrapper: PreferenceProvider,
    },
  )

  const audio = document.createElement('audio')
  vi.spyOn(audio, 'load').mockImplementation(() => undefined)
  vi.spyOn(audio, 'play').mockResolvedValue()
  vi.spyOn(audio, 'pause').mockImplementation(() => undefined)
  setElement(audio)

  if (controller === undefined) {
    throw new Error('Missing player controller')
  }

  return {audio, controller, setTracks}
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const publishQueueFromAnotherTab = (
  entries: readonly (readonly [entryId: string, track: PTrack])[],
) => {
  const value = JSON.stringify({
    entryIds: entries.map(([id]) => id),
    savedAt: Date.now(),
    trackIds: entries.map(([, track]) => track.id),
    version: 1,
  })
  localStorage.setItem(PLAYLIST_STORAGE_KEY, value)
  globalThis.dispatchEvent(
    new StorageEvent('storage', {
      key: PLAYLIST_STORAGE_KEY,
      newValue: value,
      storageArea: localStorage,
    }),
  )
  return value
}

const renderSharedQueue = async (
  entries: readonly (readonly [string, PTrack])[] = [
    ['first', TRACK],
    ['middle', NEXT_TRACK],
    ['last', THIRD_TRACK],
  ],
) => {
  const tracks = [TRACK, NEXT_TRACK, THIRD_TRACK]
  vi.spyOn(focusRoomAudio, 'loadPTrackQueueSource').mockResolvedValue({
    defaultTracks: tracks,
    tracks,
  })
  localStorage.setItem('pomo:music-shuffle:v1', 'false')
  localStorage.setItem('pomo:music-repeat:v1', '"repeat-one"')
  publishQueueFromAnotherTab(entries)
  const player = renderController(null)
  Object.defineProperty(player.audio, 'readyState', {value: HTMLMediaElement.HAVE_METADATA})
  await vi.waitFor(
    () => expect(player.controller.tracks()).toEqual(entries.map(([, track]) => track)),
    {
      interval: 1,
    },
  )
  return player
}

it('should reorder the open queue without interrupting the retained active entry', async () => {
  const {audio, controller} = await renderSharedQueue()
  controller.onPlay()
  audio.currentTime = 22
  const saved = publishQueueFromAnotherTab([
    ['middle', NEXT_TRACK],
    ['first', TRACK],
    ['last', THIRD_TRACK],
  ])

  await vi.waitFor(() => expect(controller.tracks()).toEqual([NEXT_TRACK, TRACK, THIRD_TRACK]), {
    interval: 1,
  })
  expect(controller.currentIndex()).toBe(1)
  expect(controller.currentTrack()).toBe(TRACK)
  expect(audio.currentTime).toBe(22)
  expect(audio.pause).not.toHaveBeenCalled()
  expect(localStorage.getItem(PLAYLIST_STORAGE_KEY)).toBe(saved)
})

it('should distinguish a removed playing entry from another occurrence of the same track', async () => {
  const {audio, controller} = await renderSharedQueue([
    ['first', TRACK],
    ['duplicate', TRACK],
    ['last', NEXT_TRACK],
  ])
  controller.onPlay()
  audio.currentTime = 22
  publishQueueFromAnotherTab([
    ['duplicate', TRACK],
    ['last', NEXT_TRACK],
  ])
  await vi.waitFor(() => expect(controller.currentIndex()).toBe(-1), {interval: 1})
  expect(audio.currentTime).toBe(22)

  controller.onEnded()
  await Promise.resolve()
  controller.onLoadedMetadata()
  expect(controller.currentIndex()).toBe(0)
  expect(audio.currentTime).toBe(0)
  expect(readStoredPlayback()).toHaveProperty('queueEntryId', 'duplicate')
})

it.each([
  {
    entries: [
      ['middle', NEXT_TRACK],
      ['last', THIRD_TRACK],
    ] as const,
    nextTrack: NEXT_TRACK,
  },
  {entries: [], nextTrack: undefined},
])(
  'should finish a removed track before using the updated queue ($nextTrack)',
  async ({entries, nextTrack}) => {
    const {audio, controller} = await renderSharedQueue()
    controller.onPlay()
    audio.currentTime = 22
    const saved = publishQueueFromAnotherTab(entries)

    await vi.waitFor(() => expect(controller.tracks()).toEqual(entries.map(([, track]) => track)), {
      interval: 1,
    })
    expect(controller.currentIndex()).toBe(-1)
    expect(controller.currentTrack()).toBe(TRACK)
    expect(audio.getAttribute('src')).toBe(TRACK.source)
    expect(audio.currentTime).toBe(22)
    expect(audio.pause).not.toHaveBeenCalled()

    controller.onEnded()
    await Promise.resolve()
    expect(controller.currentTrack()).toBe(nextTrack)
    if (nextTrack === undefined) {
      expect(controller.isPlaying()).toBe(false)
    } else {
      controller.onLoadedMetadata()
      expect(audio.play).toHaveBeenCalled()
    }
    expect(localStorage.getItem(PLAYLIST_STORAGE_KEY)).toBe(saved)
  },
)

it('should preserve restart playback intent until the play event follows seeked', () => {
  const {audio, controller} = renderController()

  controller.onEnded()
  expect(readStoredPlayback()).toMatchObject({
    isPlaying: true,
    positionSeconds: 0,
    trackId: TRACK.id,
  })

  controller.onSeeking()
  globalThis.dispatchEvent(new Event('pagehide'))
  controller.onSeeked()
  controller.onTimeUpdate()
  expect(readStoredPlayback()).toMatchObject({
    isPlaying: true,
    positionSeconds: 0,
    trackId: TRACK.id,
  })

  controller.onPlay()
  expect(audio.pause).not.toHaveBeenCalled()
  audio.currentTime = 8
  controller.onSeeked()
  expect(readStoredPlayback()).toMatchObject({
    isPlaying: true,
    positionSeconds: 8,
    trackId: TRACK.id,
  })
})

it('should restore the saved occurrence when a controlled playlist repeats a track ID', async () => {
  const duplicateTracks = [TRACK, TRACK, NEXT_TRACK]
  localStorage.setItem(
    PLAYBACK_STORAGE_KEY,
    JSON.stringify({
      isPlaying: false,
      positionSeconds: 8,
      savedAt: 1,
      trackId: TRACK.id,
      trackIndex: 1,
    }),
  )

  const {controller} = renderControlledController(duplicateTracks)

  await vi.waitFor(() => expect(controller.currentIndex()).toBe(1))
  expect(controller.currentTrack()).toBe(duplicateTracks[1])
})

it('should persist an adjusted position after restoring paused playback', async () => {
  localStorage.setItem(
    PLAYBACK_STORAGE_KEY,
    JSON.stringify({
      isPlaying: false,
      positionSeconds: 3,
      savedAt: 1,
      trackId: TRACK.id,
    }),
  )

  const {audio, controller} = renderController()

  await vi.waitFor(() => expect(audio.load).toHaveBeenCalled())
  Object.defineProperty(audio, 'readyState', {
    configurable: true,
    value: HTMLMediaElement.HAVE_METADATA,
  })
  controller.onLoadedMetadata()
  expect(audio.currentTime).toBe(3)

  audio.currentTime = 12
  controller.onSeeked()

  expect(readStoredPlayback()).toMatchObject({
    isPlaying: false,
    positionSeconds: 12,
    trackId: TRACK.id,
  })
})

it('should wait for controlled tracks before restoring saved playback', async () => {
  const storedPlayback = {
    isPlaying: false,
    positionSeconds: 8,
    trackId: TRACK.id,
  } satisfies PPlaybackState
  const playback = Promise.withResolvers<PPlaybackState | null>()
  vi.spyOn(focusRoomAudio, 'readPPlayback').mockReturnValueOnce(playback.promise)

  const {controller, setTracks} = renderControlledController([])

  await Promise.resolve()
  playback.resolve(storedPlayback)
  await playback.promise
  await Promise.resolve()
  await Promise.resolve()
  setTracks([NEXT_TRACK, TRACK])

  await vi.waitFor(() => expect(controller.currentIndex()).toBe(1))
  expect(controller.currentTrack()).toBe(TRACK)
})

it('should persist a failed restart as paused after releasing the pending intent', () => {
  const {controller} = renderController()

  controller.onEnded()
  controller.onError(new Error('Playback failed'))

  expect(readStoredPlayback()).toMatchObject({
    isPlaying: false,
    positionSeconds: 0,
    trackId: TRACK.id,
  })
})

it('should keep persistence active when restarting an already-playing track', () => {
  const {audio, controller} = renderController()

  controller.onPlay()
  controller.selectNextTrack()
  audio.currentTime = 6
  controller.onSeeked()

  expect(readStoredPlayback()).toMatchObject({
    isPlaying: true,
    positionSeconds: 6,
    trackId: TRACK.id,
  })
})

it('should keep a pending restart play request when seeking an already-playing track', () => {
  const {audio, controller} = renderController()

  controller.onPlay()
  controller.selectNextTrack()
  expect(audio.play).toHaveBeenCalledOnce()
  controller.onSeeking()
  Object.defineProperty(audio, 'paused', {configurable: true, value: false})
  controller.onPlay()

  expect(audio.pause).not.toHaveBeenCalled()
  expect(controller.isPlaying()).toBe(true)
})

it('should release pending restart persistence when track selection cancels playback', async () => {
  const {audio, controller} = renderController()

  Object.defineProperty(audio, 'readyState', {
    configurable: true,
    value: HTMLMediaElement.HAVE_METADATA,
  })
  controller.selectNextTrack()
  controller.selectChosenTrack(0)
  await Promise.resolve()
  audio.currentTime = 12
  controller.onSeeked()

  expect(readStoredPlayback()).toMatchObject({
    isPlaying: false,
    positionSeconds: 12,
    trackId: TRACK.id,
  })
})

it('should ignore a late play event after track selection cancels a restart', () => {
  const {controller} = renderController()

  controller.onEnded()
  controller.selectChosenTrack(0)
  controller.onPlay()

  expect(controller.isPlaying()).toBe(false)
  expect(readStoredPlayback()).toMatchObject({
    isPlaying: false,
    positionSeconds: 0,
    trackId: TRACK.id,
  })
})

it('should persist a user pause when it cancels a pending restart', () => {
  const {controller} = renderController()

  controller.onEnded()
  controller.pause()
  globalThis.dispatchEvent(new Event('pagehide'))
  controller.onSeeked()

  expect(readStoredPlayback()).toMatchObject({
    isPlaying: false,
    positionSeconds: 0,
    trackId: TRACK.id,
  })
})

it('should persist a media-controller pause intent without a native pause event', () => {
  const {controller} = renderController()

  controller.onEnded()
  controller.markPauseIntent()
  globalThis.dispatchEvent(new Event('pagehide'))

  expect(readStoredPlayback()).toMatchObject({
    isPlaying: false,
    positionSeconds: 0,
    trackId: TRACK.id,
  })
})

it('should release pending restart persistence when controlled tracks change', async () => {
  const {audio, controller, setTracks} = renderControlledController()

  controller.onEnded()
  setTracks([NEXT_TRACK])
  await Promise.resolve()
  audio.currentTime = 12
  controller.onSeeked()

  expect(readStoredPlayback()).toMatchObject({
    isPlaying: false,
    positionSeconds: 12,
    trackId: NEXT_TRACK.id,
  })
})

it('should preserve playback when controlled tracks replace the current source', async () => {
  const {controller, setTracks} = renderControlledController()

  controller.onPlay()
  setTracks([NEXT_TRACK])
  await Promise.resolve()
  controller.onPause()

  expect(controller.isPlaying()).toBe(true)
  expect(readStoredPlayback()).toMatchObject({
    isPlaying: true,
    positionSeconds: 0,
    trackId: NEXT_TRACK.id,
  })
})

it('should preserve playback preparation after an aborted source replacement error', () => {
  const {controller} = renderControlledController([TRACK, NEXT_TRACK])

  controller.onPlay()
  controller.selectChosenTrack(1)
  controller.onError({code: 1, message: 'The user aborted a request.'})

  expect(controller.isPlaying()).toBe(true)
  expect(controller.isPreparing()).toBe(true)
})

it('should preserve playback when seeking before metadata during track replacement', async () => {
  const {controller, setTracks} = renderControlledController()

  controller.onPlay()
  setTracks([NEXT_TRACK])
  await Promise.resolve()
  controller.onSeeking()
  controller.onPause()

  expect(controller.isPlaying()).toBe(true)
  expect(readStoredPlayback()).toMatchObject({
    isPlaying: true,
    positionSeconds: 0,
    trackId: NEXT_TRACK.id,
  })
})

it('should resume the media element after seeking before metadata during track replacement', async () => {
  const {audio, controller, setTracks} = renderControlledController()

  controller.onPlay()
  setTracks([NEXT_TRACK])
  await Promise.resolve()
  await Promise.resolve()
  audio.currentTime = 8
  controller.onSeeking()
  Object.defineProperty(audio, 'readyState', {
    configurable: true,
    value: HTMLMediaElement.HAVE_METADATA,
  })
  controller.onLoadedMetadata()

  expect(audio.play).toHaveBeenCalled()
})

it('should honor an explicit pause after seeking before metadata during track replacement', async () => {
  const {audio, controller, setTracks} = renderControlledController()

  controller.onPlay()
  setTracks([NEXT_TRACK])
  await Promise.resolve()
  await Promise.resolve()
  audio.currentTime = 8
  controller.onSeeking()
  controller.pause()
  Object.defineProperty(audio, 'readyState', {
    configurable: true,
    value: HTMLMediaElement.HAVE_METADATA,
  })
  controller.onLoadedMetadata()

  expect(controller.isPlaying()).toBe(false)
  expect(audio.play).not.toHaveBeenCalled()
  expect(readStoredPlayback()).toMatchObject({
    isPlaying: false,
    positionSeconds: 8,
    trackId: NEXT_TRACK.id,
  })
})

it('should not reload when controlled tracks refresh with identical track identity', async () => {
  const {audio, controller, setTracks} = renderControlledController()

  controller.onPlay()
  vi.mocked(audio.load).mockClear()
  setTracks([{...TRACK}])
  await Promise.resolve()

  expect(audio.load).not.toHaveBeenCalled()
})

it('should clamp the current index when controlled tracks shrink', async () => {
  const initialTracks = [TRACK, NEXT_TRACK, THIRD_TRACK, FOURTH_TRACK]
  const onTrackChange = vi.fn()
  const {controller, setTracks} = renderControlledController(initialTracks, onTrackChange)

  controller.selectChosenTrack(3)
  controller.onPlay()
  setTracks(initialTracks.slice(0, 2))

  expect(controller.currentIndex()).toBe(1)
  expect(controller.currentTrack()).toBe(NEXT_TRACK)

  await Promise.resolve()

  expect(controller.currentIndex()).toBe(1)
  expect(controller.currentTrack()).toBe(NEXT_TRACK)
  expect(controller.isPlaying()).toBe(true)
  expect(onTrackChange).toHaveBeenLastCalledWith(NEXT_TRACK)
  expect(onTrackChange).not.toHaveBeenCalledWith(null)
})

it('should gate internal preview resume on a recoverable snapshot acquisition', () => {
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:first')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  const first = {...TRACK, sourceBlob: new Blob(['first'])}
  const {audio, controller, setTracks} = renderControlledController([first])
  controller.play()
  controller.onPlay()
  controller.previewPlayback.start(vi.fn())
  vi.mocked(audio.play).mockClear()
  create.mockImplementation(() => {
    throw new Error('Allocation failed')
  })
  setTracks([{...first, source: 'blob:replacement', sourceBlob: new Blob(['second'])}])
  controller.previewPlayback.finish()
  expect(audio.play).not.toHaveBeenCalled()
  expect(audio.hasAttribute('src')).toBe(false)
  create.mockReturnValue('blob:recovered')
  controller.play()
  expect(audio.getAttribute('src')).toBe('blob:recovered')
  expect(audio.play).toHaveBeenCalledOnce()
})

it('should persist position before disposing the owned source without stopOnUnmount', () => {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:snapshot')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  const {audio, controller} = renderControlledController([
    {...TRACK, sourceBlob: new Blob(['audio'])},
  ])
  Object.defineProperty(audio, 'readyState', {
    configurable: true,
    value: HTMLMediaElement.HAVE_METADATA,
  })
  audio.currentTime = 27
  controller.onPlay()
  vi.mocked(audio.load).mockImplementation(() => {
    audio.currentTime = 0
  })
  cleanup()
  expect(readStoredPlayback()).toMatchObject({
    isPlaying: true,
    positionSeconds: 27,
    trackId: TRACK.id,
  })
  expect(audio.hasAttribute('src')).toBe(false)
})

it('should keep a selected snapshot source and position across metadata and pause/stop', () => {
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:stable')
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  const first = {...TRACK, sourceBlob: new Blob(['first'])}
  const {audio, controller, setTracks} = renderControlledController([first])
  audio.currentTime = 19
  setTracks([{...first, title: 'Renamed'}])
  controller.pause()
  controller.stop()
  expect(audio.currentTime).toBe(19)
  expect(audio.getAttribute('src')).toBe('blob:stable')
  expect(create).toHaveBeenCalledOnce()
  expect(revoke).not.toHaveBeenCalled()
})

it('should acquire the selected snapshot before restoring automatic playback', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.99)
  const create = vi
    .spyOn(URL, 'createObjectURL')
    .mockReturnValueOnce('blob:first')
    .mockReturnValue('blob:second')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  const {audio, controller} = renderControlledController([
    {...TRACK, sourceBlob: new Blob(['first'])},
    {...NEXT_TRACK, sourceBlob: new Blob(['second'])},
  ])
  Object.defineProperty(audio, 'readyState', {
    configurable: true,
    value: HTMLMediaElement.HAVE_METADATA,
  })
  controller.play()
  controller.onPlay()
  vi.mocked(audio.play).mockClear()
  controller.selectChosenTrack(1)
  await Promise.resolve()
  controller.onLoadedMetadata()
  expect(create).toHaveBeenCalledTimes(2)
  expect(audio.getAttribute('src')).toBe('blob:second')
  expect(audio.play).toHaveBeenCalledOnce()
})
