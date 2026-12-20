import {type Accessor, batch} from 'solid-js'
import {createInitialPlaybackState, type PTrack} from '../../features/focus-room-audio'
import {matchLegacyQueueEntries} from '../../features/focus-room-audio/playlist-entry'
import type {PlaybackOrder} from './use-playback-order'

export interface DetachedTrack {
  readonly entryId: string | undefined
  readonly track: PTrack
}

interface SharedQueuePlaybackOptions {
  /** 현재 대기열 밖에서 재생 중인 곡이다. */
  readonly detached: Accessor<DetachedTrack | null>
  /** 대기열 밖에서 재생할 곡을 설정하거나 해제한다. */
  readonly setDetached: (track: DetachedTrack | null) => void
  /** 대기열에서 선택한 인덱스다. 목록 밖의 곡을 재생할 때는 다음 곡의 기준 위치다. */
  readonly index: Accessor<number>
  /** 화면과 탐색 순서에 적용된 대기열이다. */
  readonly tracks: Accessor<readonly PTrack[]>
  /** 현재 대기열의 항목 ID다. */
  readonly entryIds: Accessor<readonly string[]>
  /** 재생 중인 곡과 항목 ID를 읽는다. 목록 밖에 있을 때도 현재 재생을 반환한다. */
  readonly readActiveTrack: () => DetachedTrack | null
  /** 로딩 또는 재생 중인 곡의 소스를 유지해야 하는지 판단한다. */
  readonly shouldRetainTrack: () => boolean
  /** 재생 중인 곡을 교체할 때 이전에 요청한 재시도와 복원 위치를 취소한다. */
  readonly clearPendingPlayback: () => void
  /** 대기열 내용과 선택 위치를 함께 적용한다. 저장소에 다시 기록하지 않는다. */
  readonly applyQueue: (
    tracks: readonly PTrack[],
    entryIds: readonly string[],
    index: number,
  ) => void
  /** 대기열을 명시적으로 비울 때 목록 밖의 곡도 정지하고 현재 위치를 저장한다. */
  readonly clearQueue: () => void
  /** 이어갈 곡이 없을 때 목록 밖의 곡을 정지하고 현재 위치를 저장한다. */
  readonly stopPlayback: () => void
  /** 사용자가 다음 곡을 선택하기 전에 재생이 진행 중인지 확인한다. */
  readonly isPlaying: Accessor<boolean>
  /** 대기열 적용 뒤 반복·셔플 순서를 갱신하고 재생을 이어간다. */
  readonly order: Pick<
    PlaybackOrder,
    | 'canNavigateNextTrack'
    | 'handleEnded'
    | 'resetOrder'
    | 'selectChosenTrack'
    | 'selectNextTrack'
    | 'shuffleEnabled'
  >
}

/** 다른 창의 편집을 적용하면서 이미 시작된 곡을 끝까지 재생한다. */
export const createSharedQueuePlayback = (options: SharedQueuePlaybackOptions) => {
  const apply = (nextTracks: readonly PTrack[], entryIds?: readonly string[]) => {
    const active = options.readActiveTrack()
    const trackIds = nextTracks.map(({id}) => id)
    const nextIds =
      entryIds ?? matchLegacyQueueEntries(options.tracks(), options.entryIds(), trackIds)
    const retainedIndex = nextIds.indexOf(active?.entryId ?? '')
    const retained = active !== null && nextTracks[retainedIndex]?.id === active.track.id
    const keepPlaying = options.detached() !== null || options.shouldRetainTrack()
    const detached = !retained && keepPlaying ? active : null
    const nextIndex = retained
      ? retainedIndex
      : Math.min(options.index(), Math.max(0, nextTracks.length - 1))
    const updatedTracks = retained
      ? nextTracks.map((track, index) => (index === retainedIndex ? active.track : track))
      : nextTracks

    if (!retained && detached === null) {
      options.clearPendingPlayback()
    }
    batch(() => {
      options.setDetached(detached)
      options.applyQueue(updatedTracks, nextIds, nextIndex)
    })
    options.order.resetOrder()
  }

  const stopDetached = () => {
    options.stopPlayback()
    options.setDetached(null)
  }
  const continueQueue = (shouldResume: boolean) => {
    const trackCount = options.tracks().length
    if (trackCount === 0) {
      stopDetached()
      return
    }
    const index = options.order.shuffleEnabled()
      ? createInitialPlaybackState({shuffleEnabled: true, trackCount}).currentIndex
      : options.index()
    options.order.selectChosenTrack(index, shouldResume)
  }
  return {
    apply,
    canNavigateNextTrack: () =>
      options.detached() === null
        ? options.order.canNavigateNextTrack()
        : options.tracks().length > 0,
    clear() {
      if (options.detached() !== null && options.tracks().length === 0) {
        stopDetached()
        return
      }
      options.clearQueue()
      options.setDetached(null)
    },
    onEnded() {
      if (options.detached() === null) {
        options.order.handleEnded()
      } else {
        continueQueue(true)
      }
    },
    selectNext() {
      if (options.detached() === null) {
        options.order.selectNextTrack()
      } else {
        continueQueue(options.isPlaying())
      }
    },
  }
}
