/** @vitest-environment jsdom */

import {createRoot, createSignal} from 'solid-js'
import {afterEach, expect, it, onTestFinished, vi} from 'vitest'

import type {PlaylistPreference, PPlaybackState, PTrack} from '../../../features/focus-room-audio'
import {resolveStoredPlaylistTracks} from '../resolve-stored-playlist-tracks'
import {usePlaylistRestoration} from '../use-playlist-restoration'

const audioMocks = vi.hoisted(() => ({
  loadPTrackQueueSource: vi.fn(),
  readPPlayback: vi.fn(),
}))

vi.mock('../../../features/focus-room-audio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../features/focus-room-audio')>()),
  ...audioMocks,
}))
vi.mock('../resolve-stored-playlist-tracks', () => ({resolveStoredPlaylistTracks: vi.fn()}))

const TRACK = {
  artist: 'Artist',
  durationSeconds: 120,
  id: 'track-1',
  source: '/track-1.mp3',
  title: 'Track 1',
} as const satisfies PTrack

const PLAYBACK = {
  isPlaying: false,
  positionSeconds: 8,
  trackId: TRACK.id,
} as const satisfies PPlaybackState

afterEach(() => {
  vi.restoreAllMocks()
})

it('should restore controlled playback after a revision changes while tracks are pending', async () => {
  const playback = Promise.withResolvers<PPlaybackState | null>()
  audioMocks.readPPlayback.mockReturnValueOnce(playback.promise)
  const [tracks, setTracks] = createSignal<readonly PTrack[]>([])
  let playbackRevision = 0
  const onRestore = vi.fn()

  const dispose = createRoot(() => {
    usePlaylistRestoration({
      isCurrentPlaylist: () => false,
      isQueueControlled: () => true,
      onCorruptTrack: vi.fn(),
      onError: vi.fn(),
      onLoad: ({defaultTracks}) => defaultTracks,
      onLoadSettled: vi.fn(),
      onPlaylistChange: vi.fn(),
      onPlaylistError: vi.fn(),
      onRestore,
      playbackRevision: () => playbackRevision,
      queueRevision: () => 0,
      savedPlaylist: () => null,
      shufflePreferenceReady: () => true,
      tracks,
    })
    return () => undefined
  })

  playback.resolve(PLAYBACK)
  await playback.promise
  await Promise.resolve()
  expect(onRestore).not.toHaveBeenCalled()
  playbackRevision = 1
  setTracks([TRACK])
  await Promise.resolve()

  expect(onRestore).toHaveBeenCalledExactlyOnceWith([TRACK], PLAYBACK)
  dispose()
})

it('should skip controlled playback when revision changes after tracks are ready', async () => {
  const playback = Promise.withResolvers<PPlaybackState | null>()
  audioMocks.readPPlayback.mockReturnValueOnce(playback.promise)
  const [tracks] = createSignal<readonly PTrack[]>([TRACK])
  let playbackRevision = 0
  const onRestore = vi.fn()

  const dispose = createRoot(() => {
    usePlaylistRestoration({
      isCurrentPlaylist: () => false,
      isQueueControlled: () => true,
      onCorruptTrack: vi.fn(),
      onError: vi.fn(),
      onLoad: ({defaultTracks}) => defaultTracks,
      onLoadSettled: vi.fn(),
      onPlaylistChange: vi.fn(),
      onPlaylistError: vi.fn(),
      onRestore,
      playbackRevision: () => playbackRevision,
      queueRevision: () => 0,
      savedPlaylist: () => null,
      shufflePreferenceReady: () => true,
      tracks,
    })
    return () => undefined
  })

  playbackRevision = 1
  playback.resolve(PLAYBACK)
  await playback.promise
  await Promise.resolve()

  expect(onRestore).not.toHaveBeenCalled()
  dispose()
})

it('should ignore a saved playlist after a newer update finishes resolving', async () => {
  const firstTrack = {...TRACK, id: 'first-update'}
  const latestTrack = {...TRACK, id: 'latest-update'}
  const previous = Promise.withResolvers<readonly PTrack[]>()
  const resolveTracks = vi.mocked(resolveStoredPlaylistTracks)
  resolveTracks
    .mockReset()
    .mockReturnValueOnce(previous.promise)
    .mockResolvedValueOnce([latestTrack])
  audioMocks.readPPlayback.mockResolvedValueOnce(null)
  audioMocks.loadPTrackQueueSource.mockResolvedValueOnce({defaultTracks: [TRACK], tracks: [TRACK]})
  const [savedPlaylist, setSavedPlaylist] = createSignal<PlaylistPreference>({trackIds: null})
  const onPlaylistChange = vi.fn()

  createRoot((dispose) => {
    onTestFinished(dispose)
    usePlaylistRestoration({
      isCurrentPlaylist: () => false,
      isQueueControlled: () => false,
      onCorruptTrack: vi.fn(),
      onError: vi.fn(),
      onLoad: ({defaultTracks}) => defaultTracks,
      onLoadSettled: vi.fn(),
      onPlaylistChange,
      onPlaylistError: vi.fn(),
      onRestore: vi.fn(),
      playbackRevision: () => 0,
      queueRevision: () => 0,
      savedPlaylist,
      shufflePreferenceReady: () => true,
      tracks: () => [TRACK],
    })
  })
  setSavedPlaylist({trackIds: [firstTrack.id]})
  await vi.waitFor(() => expect(resolveTracks).toHaveBeenCalledOnce(), {interval: 1})

  setSavedPlaylist({trackIds: [latestTrack.id]})
  await vi.waitFor(() => expect(onPlaylistChange).toHaveBeenCalledWith([latestTrack], undefined), {
    interval: 1,
  })
  previous.resolve([firstTrack])
  await previous.promise
  await Promise.resolve()

  expect(onPlaylistChange).toHaveBeenCalledTimes(1)
})
