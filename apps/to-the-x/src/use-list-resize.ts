import {type Accessor, createEffect, createMemo, createSignal} from 'solid-js'
const MINIMUM = 200
const CONTENT_MINIMUM = 320
const INITIAL_WIDTH = 256
const SPACING = 8
const BREAKPOINT = 768
const KEY_STEP = 16
interface PointerDrag {
  readonly pointer: number
  readonly start: number
  readonly width: number
}
export interface UseListResizeProps {
  /** Current container width in pixels; resizing is disabled below the side-by-side breakpoint. */
  readonly available: Accessor<number>
}
export interface ListResize {
  readonly width: Accessor<number>
  readonly maximum: Accessor<number>
  readonly minimum: number
  readonly dragging: Accessor<boolean>
  readonly begin: (pointer: number, position: number) => void
  readonly move: (pointer: number, position: number) => void
  readonly end: (pointer: number) => void
  readonly keyboard: (key: string) => boolean
  readonly reset: () => void
}
export const useListResize = (props: UseListResizeProps): ListResize => {
  const [preferred, setPreferred] = createSignal(INITIAL_WIDTH)
  const [drag, setDrag] = createSignal<PointerDrag | null>(null)
  const enabled = () => props.available() >= BREAKPOINT
  const maximum = createMemo(() => {
    const available = props.available()
    return Math.max(MINIMUM, available > 0 ? available - CONTENT_MINIMUM - SPACING : INITIAL_WIDTH)
  })
  const clamp = (value: number) => Math.round(Math.min(maximum(), Math.max(MINIMUM, value)))
  const width = createMemo(() => clamp(preferred()))
  createEffect(enabled, (resizable) => {
    if (!resizable) {
      setDrag(null)
    }
  })
  const begin = (pointer: number, position: number) => {
    if (enabled() && drag() === null) {
      setDrag({pointer, start: position, width: width()})
    }
  }
  const move = (pointer: number, position: number) => {
    const current = drag()
    if (current !== null && current.pointer === pointer) {
      setPreferred(clamp(current.width + position - current.start))
    }
  }
  const end = (pointer: number) => {
    if (drag()?.pointer === pointer) {
      setDrag(null)
    }
  }
  const keyboard = (key: string): boolean => {
    if (!enabled()) {
      return false
    }
    switch (key) {
      case 'ArrowLeft':
        setPreferred(clamp(width() - KEY_STEP))
        return true
      case 'ArrowRight':
        setPreferred(clamp(width() + KEY_STEP))
        return true
      case 'Home':
        setPreferred(MINIMUM)
        return true
      case 'End':
        setPreferred(maximum())
        return true
      default:
        return false
    }
  }
  return {
    begin,
    dragging: () => drag() !== null,
    end,
    keyboard,
    maximum,
    minimum: MINIMUM,
    move,
    reset: () => setPreferred(INITIAL_WIDTH),
    width,
  }
}
