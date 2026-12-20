import {createShuffleQueue} from './shuffle-queue'

export interface CreateInitialPlaybackStateOptions {
  readonly shuffleEnabled: boolean
  readonly trackCount: number
}

export interface InitialPlaybackState {
  readonly currentIndex: number
  readonly queue: number[]
}

export const createInitialPlaybackState = (
  options: CreateInitialPlaybackStateOptions,
): InitialPlaybackState => {
  const queue = options.shuffleEnabled ? createShuffleQueue({trackCount: options.trackCount}) : []

  return {currentIndex: queue.shift() ?? 0, queue}
}
