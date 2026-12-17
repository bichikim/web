import type {Accessor} from 'solid-js'
import type {Observer} from 'gsap/Observer'
import {
  advanceWheelGesture,
  INITIAL_WHEEL_GESTURE,
  STORY_GESTURE_DISTANCE,
} from './advance-wheel-gesture'
import {STORY_CUTS} from './frame'

const ACTION_CONTROL_SELECTOR = 'button,a[href],[role="button"]'

interface ConnectStoryInputProps {
  /** Mounted stage whose document owns viewport-wide gestures. */
  readonly target: HTMLElement
  /** Currently committed chapter, or -1 for the interactive playground. */
  readonly chapter: Accessor<number>
  /** True until the complete cover-and-reveal animation has finished. */
  readonly transitioning: Accessor<boolean>
  /** A pixel hit has given the character ownership of the current pointer. */
  readonly dragging?: Accessor<boolean>
  /** Requests a destination without queuing input received during a transition. */
  readonly request: (chapter: number) => void
}

const isControl = (event: Event) =>
  Boolean(
    event.target instanceof Element &&
    event.target.closest('[popover],input,textarea,select,[contenteditable]'),
  )

const isTouch = (event: Event) =>
  event.type.startsWith('touch') || ('pointerType' in event && event.pointerType === 'touch')

const ignoreCheck = (event: Event, pointer: boolean, dragging: boolean) =>
  isControl(event) ||
  (event instanceof WheelEvent &&
    (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))) ||
  Boolean(
    pointer &&
    event.target instanceof Element &&
    (event.target.closest('[data-character-drag]')
      ? dragging || !isTouch(event)
      : event.target.closest(ACTION_CONTROL_SELECTOR)),
  )

const keyboardChapter = (event: KeyboardEvent, chapter: number) => {
  switch (event.key) {
    case 'ArrowDown':
    case 'PageDown':
      return chapter + 1
    case 'ArrowUp':
    case 'PageUp':
      return chapter - 1
    case ' ':
      return chapter + (event.shiftKey ? -1 : 1)
    case 'Home':
      return -1
    case 'End':
      return STORY_CUTS.length - 1
    default:
      return null
  }
}

/** Connects Observer and keyboard input; the returned cleanup releases both, including pending setup. */
export const connectStoryInput = (props: ConnectStoryInputProps) => {
  const inputs: Observer[] = []
  let disposed = false
  const requestChapter = (chapter: number) => {
    if (!disposed && !props.transitioning() && chapter >= -1 && chapter < STORY_CUTS.length) {
      props.request(chapter)
    }
  }
  let wheel = INITIAL_WHEEL_GESTURE
  let swipeChapter: number | null = null
  const handleWheel = ({deltaY, event}: Observer) => {
    const {state, step} = advanceWheelGesture(wheel, {
      deltaY,
      timeStamp: event.timeStamp,
      transitioning: props.transitioning(),
    })
    wheel = state
    if (step !== null) {
      requestChapter(props.chapter() + step)
    }
  }
  const handleSwipe = ({axis, startY, y}: Observer) => {
    const chapter = swipeChapter
    if (chapter === null || axis !== 'y' || startY === undefined || y === undefined) {
      return
    }
    if (props.transitioning() || props.chapter() !== chapter) {
      swipeChapter = null
      return
    }
    const distance = startY - y
    if (Math.abs(distance) >= STORY_GESTURE_DISTANCE) {
      swipeChapter = null
      requestChapter(chapter + Math.sign(distance))
    }
  }
  const handleKey = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      isControl(event) ||
      (event.key === ' ' &&
        event.target instanceof Element &&
        event.target.closest(ACTION_CONTROL_SELECTOR))
    ) {
      return
    }
    const chapter = keyboardChapter(event, props.chapter())
    if (chapter !== null) {
      event.preventDefault()
      if (!event.repeat) {
        requestChapter(chapter)
      }
    }
  }
  globalThis.addEventListener('keydown', handleKey)
  const initialize = async () => {
    const [{gsap}, {Observer: InputObserver}] = await Promise.all([
      import('gsap'),
      import('gsap/Observer'),
    ])
    if (disposed) {
      return
    }
    gsap.registerPlugin(InputObserver)
    const options = {
      capture: true,
      ignoreCheck: (event, pointer) => ignoreCheck(event, pointer, props.dragging?.() === true),
      preventDefault: true,
      target: props.target.ownerDocument,
    } satisfies Observer.ObserverVars
    inputs.push(
      InputObserver.create({
        ...options,
        // Read the transition state at the wheel event, before a frame can combine inputs.
        debounce: false,
        onChangeY: handleWheel,
        onStop: () => {
          wheel = INITIAL_WHEEL_GESTURE
        },
        type: 'wheel',
      }),
    )
    inputs.push(
      InputObserver.create({
        ...options,
        allowClicks: true,
        dragMinimum: 12,
        lockAxis: true,
        onDrag: handleSwipe,
        onPress: () => {
          swipeChapter = props.transitioning() ? null : props.chapter()
        },
        onRelease: () => {
          swipeChapter = null
        },
        type: 'touch',
      }),
    )
  }
  initialize().catch((cause: unknown) => {
    if (!disposed) {
      console.error('Story gesture input failed', cause)
    }
  })
  return () => {
    disposed = true
    inputs.forEach((input) => input.kill())
    globalThis.removeEventListener('keydown', handleKey)
  }
}
