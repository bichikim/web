/** @vitest-environment jsdom */
import {getLocale, overwriteGetLocale} from '@paraglide/runtime'
import {PTooltipContent, PTooltipProvider} from '../../tooltip'

import {cleanup, fireEvent, render, screen} from '@solidjs/testing-library'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {PSwipeTrackItem} from '../PSwipeTrackItem'

const TRACK = {
  artist: 'Artist',
  durationSeconds: 1,
  id: 'one',
  source: '/one.mp3',
  title: 'One',
} as const

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number

  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init)
    this.pointerId = init.pointerId ?? 0
  }
}

const renderTrack = (accessibleName = 'One · Artist · 밀어서 삭제') => {
  const onRemove = vi.fn()
  const onSelect = vi.fn()
  render(() => (
    <PSwipeTrackItem
      current={false}
      index={0}
      onRemove={onRemove}
      onSelect={onSelect}
      track={TRACK}
    />
  ))

  return {
    button: screen.getByRole('button', {name: accessibleName}),
    onRemove,
    onSelect,
  }
}

const swipe = (button: HTMLElement, endX: number) => {
  fireEvent.pointerDown(button, {button: 0, clientX: 0, clientY: 0, pointerId: 1})
  fireEvent.pointerMove(button, {clientX: endX, clientY: 0, pointerId: 1})
  fireEvent.pointerUp(button, {clientX: endX, clientY: 0, pointerId: 1})
}

const installPointerCapture = (button: HTMLElement) => {
  const hasPointerCapture = vi.fn(() => true)
  const releasePointerCapture = vi.fn()
  const setPointerCapture = vi.fn()

  Object.defineProperties(button, {
    hasPointerCapture: {configurable: true, value: hasPointerCapture},
    releasePointerCapture: {configurable: true, value: releasePointerCapture},
    setPointerCapture: {configurable: true, value: setPointerCapture},
  })

  return {hasPointerCapture, releasePointerCapture, setPointerCapture}
}

describe('PSwipeTrackItem', () => {
  beforeEach(() => vi.stubGlobal('PointerEvent', TestPointerEvent))

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('should announce the English swipe hint and the ready-to-delete state', () => {
    const originalGetLocale = getLocale
    overwriteGetLocale(() => 'en')
    try {
      const {button} = renderTrack('One · Artist · Swipe to delete')
      fireEvent.pointerDown(button, {button: 0, clientX: 0, clientY: 0, pointerId: 1})
      fireEvent.pointerMove(button, {clientX: 64, clientY: 0, pointerId: 1})

      expect(screen.getByText('One, release to delete')).toHaveAttribute('aria-live', 'polite')
      fireEvent.pointerCancel(button, {pointerId: 1})
      expect(screen.queryByText('One, release to delete')).toBeNull()
    } finally {
      overwriteGetLocale(originalGetLocale)
    }
  })

  it.each([false, true])('should show the full title on hover when current is %s', (current) => {
    vi.useFakeTimers()
    vi.stubGlobal('CSS', {supports: () => true})
    Object.defineProperty(HTMLElement.prototype, 'showPopover', {
      configurable: true,
      value: vi.fn(),
    })
    Object.defineProperty(HTMLElement.prototype, 'hidePopover', {
      configurable: true,
      value: vi.fn(),
    })
    try {
      const {container} = render(() => (
        <PTooltipProvider>
          <PSwipeTrackItem current={current} index={0} onSelect={vi.fn()} track={TRACK} />
          <PTooltipContent />
        </PTooltipProvider>
      ))
      const title = container.querySelector('button')?.firstElementChild?.nextElementSibling
      expect(title).not.toBeNull()
      fireEvent.pointerEnter(title!)
      vi.advanceTimersByTime(400)
      const tooltip = screen.getByRole('tooltip')
      expect(tooltip).toHaveTextContent(TRACK.title)
      expect(title).toHaveAttribute('aria-describedby', tooltip.id)
      expect(tooltip.showPopover).toHaveBeenCalledOnce()
    } finally {
      cleanup()
      vi.useRealTimers()
      Reflect.deleteProperty(HTMLElement.prototype, 'showPopover')
      Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover')
    }
  })

  it.each([-64, 64])('should remove after crossing the swipe threshold at %i pixels', (endX) => {
    const {button, onRemove} = renderTrack()

    swipe(button, endX)

    expect(onRemove).toHaveBeenCalledOnce()
  })

  it('should restore the row and suppress selection after a short swipe', () => {
    const {button, onRemove, onSelect} = renderTrack()

    swipe(button, 63)
    fireEvent.click(button, {detail: 1})

    expect(onRemove).not.toHaveBeenCalled()
    expect(onSelect).not.toHaveBeenCalled()
    expect(button.style.transform).toBe('')
    expect(button.closest('li')?.style.getPropertyValue('--pomo-swipe-offset')).toBe('0px')
  })

  it('should preserve selection after a vertical gesture', () => {
    const {button, onRemove, onSelect} = renderTrack()

    fireEvent.pointerDown(button, {button: 0, clientX: 0, clientY: 0, pointerId: 1})
    fireEvent.pointerMove(button, {clientX: 2, clientY: 20, pointerId: 1})
    fireEvent.pointerUp(button, {clientX: 2, clientY: 20, pointerId: 1})
    fireEvent.click(button)

    expect(onRemove).not.toHaveBeenCalled()
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('should ignore movement below the drag intent threshold', () => {
    const {button, onRemove, onSelect} = renderTrack()

    fireEvent.pointerDown(button, {button: 0, clientX: 0, clientY: 0, pointerId: 1})
    fireEvent.pointerMove(button, {clientX: 7, clientY: 0, pointerId: 1})

    expect(button.style.transform).toBe('')

    fireEvent.pointerUp(button, {clientX: 7, clientY: 0, pointerId: 1})
    fireEvent.click(button)

    expect(onRemove).not.toHaveBeenCalled()
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('should cap a continuing horizontal drag and reset it after pointer cancellation', () => {
    const {button, onRemove, onSelect} = renderTrack()
    const pointerCapture = installPointerCapture(button)

    fireEvent.pointerDown(button, {button: 0, clientX: 0, clientY: 0, pointerId: 1})
    fireEvent.pointerMove(button, {clientX: 65, clientY: 0, pointerId: 1})
    fireEvent.pointerMove(button, {clientX: 200, clientY: 0, pointerId: 1})

    const swipeLayers = button.closest('li')?.querySelectorAll(':scope > div')

    expect(button.style.transform).toBe('')
    expect(button.classList.contains('[transform:translateX(var(--pomo-swipe-offset))]')).toBe(true)
    expect(button.closest('li')?.style.getPropertyValue('--pomo-swipe-offset')).toBe('80px')
    expect(button.dataset.swipeDeleteReady).toBe('')
    expect(button.classList.contains('transition-none')).toBe(true)
    expect(swipeLayers?.[0]).not.toHaveAttribute('style')
    expect(swipeLayers?.[1]).not.toHaveAttribute('style')
    expect(swipeLayers?.[0]?.classList.contains('w-[max(0px,var(--pomo-swipe-offset))]')).toBe(true)
    expect(
      swipeLayers?.[1]?.classList.contains('w-[max(0px,calc(-1*var(--pomo-swipe-offset)))]'),
    ).toBe(true)
    expect(screen.getByText('One, 놓으면 삭제')).toBeInTheDocument()

    fireEvent.pointerCancel(button, {pointerId: 2})
    expect(button.closest('li')?.style.getPropertyValue('--pomo-swipe-offset')).toBe('80px')

    fireEvent.pointerCancel(button, {pointerId: 1})
    fireEvent.click(button, {detail: 1})

    expect(button.style.transform).toBe('')
    expect(button.closest('li')?.style.getPropertyValue('--pomo-swipe-offset')).toBe('0px')
    expect(onRemove).not.toHaveBeenCalled()
    expect(onSelect).not.toHaveBeenCalled()
    expect(pointerCapture.setPointerCapture).toHaveBeenCalledWith(1)
    expect(pointerCapture.hasPointerCapture).toHaveBeenCalledWith(1)
    expect(pointerCapture.releasePointerCapture).toHaveBeenCalledWith(1)

    fireEvent.click(button)
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('should ignore non-primary and unmatched pointer events', () => {
    const {button, onRemove, onSelect} = renderTrack()

    fireEvent.pointerDown(button, {button: 2, clientX: 0, clientY: 0, pointerId: 1})
    fireEvent.pointerMove(button, {clientX: 80, clientY: 0, pointerId: 1})
    fireEvent.pointerUp(button, {clientX: 80, clientY: 0, pointerId: 1})
    fireEvent(button, new TestPointerEvent('lostpointercapture', {pointerId: 1}))
    fireEvent.click(button)

    expect(button.style.transform).toBe('')
    expect(onRemove).not.toHaveBeenCalled()
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('should restore the row when pointer capture is lost', () => {
    const {button, onRemove, onSelect} = renderTrack()

    fireEvent.pointerDown(button, {button: 0, clientX: 0, clientY: 0, pointerId: 1})
    fireEvent.pointerMove(button, {clientX: 40, clientY: 0, pointerId: 1})
    fireEvent(button, new TestPointerEvent('lostpointercapture', {pointerId: 2}))
    expect(button.style.transform).toBe('')
    expect(button.closest('li')?.style.getPropertyValue('--pomo-swipe-offset')).toBe('40px')

    fireEvent(button, new TestPointerEvent('lostpointercapture', {pointerId: 1}))
    fireEvent.click(button, {detail: 1})

    expect(onRemove).not.toHaveBeenCalled()
    expect(onSelect).not.toHaveBeenCalled()
    expect(button.style.transform).toBe('')
    expect(button.closest('li')?.style.getPropertyValue('--pomo-swipe-offset')).toBe('0px')
  })

  it.each(['Delete', 'Backspace'])('should provide %s as a gesture alternative', (key) => {
    const {button, onRemove} = renderTrack()

    fireEvent.keyDown(button, {key: 'Enter'})
    expect(onRemove).not.toHaveBeenCalled()

    fireEvent.keyDown(button, {key})

    expect(onRemove).toHaveBeenCalledOnce()
    expect(button.getAttribute('aria-keyshortcuts')).toBe('Delete Backspace')
  })

  it('should render the current track without removal affordances', () => {
    const onSelect = vi.fn()
    render(() => <PSwipeTrackItem current index={1} onSelect={onSelect} track={TRACK} />)
    const button = screen.getByRole('button', {name: 'One · Artist'})

    expect(button.getAttribute('aria-current')).toBe('true')
    expect(button.getAttribute('aria-keyshortcuts')).toBeNull()
    expect(button).not.toHaveAttribute('title')
    expect(button.classList.contains('bg-primary-soft')).toBe(true)
    expect(button.textContent).toContain('2')
    expect(button.textContent).toContain('One')
    expect(button.textContent).toContain('Artist')

    fireEvent.pointerDown(button, {button: 0, clientX: 0, clientY: 0, pointerId: 1})
    fireEvent.pointerMove(button, {clientX: 80, clientY: 0, pointerId: 1})
    fireEvent.pointerUp(button, {clientX: 80, clientY: 0, pointerId: 1})
    fireEvent.keyDown(button, {key: 'Delete'})
    fireEvent.click(button)

    expect(button.style.transform).toBe('')
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('should clip the swipe layer without hiding the rendered track content', () => {
    const {button} = renderTrack()
    const listItem = button.closest('li')

    expect(listItem?.classList.contains('overflow-clip')).toBe(true)
    expect(listItem?.classList.contains('overflow-hidden')).toBe(false)
    expect(button.textContent).toContain('One')
    expect(button.textContent).toContain('Artist')
  })
})

it('should accept keyboard activation after a pointer swipe is cancelled', () => {
  vi.stubGlobal('PointerEvent', TestPointerEvent)
  try {
    const {button, onRemove, onSelect} = renderTrack()
    fireEvent.pointerDown(button, {button: 0, clientX: 0, clientY: 0, pointerId: 1})
    fireEvent.pointerMove(button, {clientX: 65, clientY: 0, pointerId: 1})
    fireEvent.pointerCancel(button, {pointerId: 1})
    fireEvent.click(button, {detail: 0})
    expect(onRemove).not.toHaveBeenCalled()
    expect(onSelect).toHaveBeenCalledOnce()
  } finally {
    cleanup()
    vi.unstubAllGlobals()
  }
})
