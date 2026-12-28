/** @vitest-environment jsdom */
import {createRoot, createSignal} from 'solid-js'
import {afterEach, beforeEach, expect, it} from 'vitest'
import {cleanup, renderHook} from '@solidjs/testing-library'
import {PreferenceProvider} from '../src/hooks/use-preference'
import {usePlaybackOrder} from '../src/components/media-player/use-playback-order'

beforeEach(() => localStorage.clear())
afterEach(cleanup)

/**
 * Non-integer shuffle queue entries are invalid for both manual navigation
 * (resolveManualNavigation requires Number.isInteger) and normalizeTrackIndex.
 * After natural track end, selectRandomTrack still pops the head but returns
 * without onSelect or onStop, leaving playback ended with no stopped state.
 */
it('should call onStop when natural ending cannot consume a non-integer shuffle queue head', () => {
  createRoot((dispose) => {
    const [index, setIndex] = createSignal(0)
    let stops = 0
    let selections = 0
    const order = renderHook(
      () =>
        usePlaybackOrder({
          createShuffleQueue: () => [],
          currentIndex: index,
          initialQueue: [1.5],
          onRestart: () => undefined,
          onSelect: (selection) => {
            selections += 1
            setIndex(selection.index)
          },
          onStop: () => {
            stops += 1
          },
          trackCount: () => 3,
        }),
      {wrapper: PreferenceProvider},
    ).result

    order.toggleRepeatMode('repeat-all')

    order.handleEnded()

    expect(selections).toBe(0)
    expect(stops).toBe(1)
    expect(index()).toBe(0)

    dispose()
  })
})