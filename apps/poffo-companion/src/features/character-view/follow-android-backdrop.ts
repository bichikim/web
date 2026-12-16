import {invoke} from '@tauri-apps/api/core'

type Bounds = readonly [number, number, number, number]

interface BackdropRegion {
  readonly bounds: Bounds
  readonly clip: Bounds
  readonly radii: Bounds
  readonly fadeEnd: number
}

interface BackdropLayout {
  readonly radius: number
  readonly regions: readonly BackdropRegion[]
}

const SURFACE_SELECTOR = '[data-backdrop-glass]'
const HISTORY_SELECTOR = '[data-chat-backdrop-history]'
const HISTORY_FADE_REMS = 1.25
const MAXIMUM_VISIBLE_REGIONS = 16

const normalize = (bounds: DOMRectReadOnly, stage: DOMRectReadOnly): Bounds => [
  (bounds.left - stage.left) / stage.width,
  (bounds.top - stage.top) / stage.width,
  (bounds.right - stage.left) / stage.width,
  (bounds.bottom - stage.top) / stage.width,
]

const readRegion = (element: HTMLElement, stage: DOMRectReadOnly): BackdropRegion[] => {
  const bounds = normalize(element.getBoundingClientRect(), stage)
  const history = element.closest<HTMLElement>(HISTORY_SELECTOR)
  const viewport = history === null ? stage : history.getBoundingClientRect()
  const [left, top, right, bottom] = normalize(viewport, stage)
  const clip: Bounds = [
    Math.max(0, left, bounds[0]),
    Math.max(0, top, bounds[1]),
    Math.min(1, right, bounds[2]),
    Math.min(stage.height / stage.width, bottom, bounds[3]),
  ]
  if (clip[0] >= clip[2] || clip[1] >= clip[3]) {
    return []
  }
  const style = getComputedStyle(element)
  if (style.visibility === 'hidden') {
    return []
  }
  const radius = (value: string) => Number.parseFloat(value) / stage.width
  const fade =
    history !== null && history.scrollTop > 0
      ? (HISTORY_FADE_REMS *
          Number.parseFloat(getComputedStyle(document.documentElement).fontSize)) /
        stage.width
      : 0
  return [
    {
      bounds,
      clip,
      fadeEnd: Math.max(clip[1], top + fade),
      radii: [
        radius(style.borderTopLeftRadius),
        radius(style.borderTopRightRadius),
        radius(style.borderBottomRightRadius),
        radius(style.borderBottomLeftRadius),
      ],
    },
  ]
}

/** Sends visible glass regions to the native renderer when their layout changes. */
export const followAndroidBackdrop = (id: number, canvas: HTMLCanvasElement) => {
  const root = canvas.closest('main')
  const controller = new AbortController()
  let frame = 0
  let previous = ''
  let waiting: BackdropLayout | undefined
  let sending = false
  const send = () => {
    if (sending || waiting === undefined || controller.signal.aborted) {
      return
    }
    const layout = waiting
    waiting = undefined
    sending = true
    invoke('puppet_android_backdrop_blur', {id, layout})
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          console.warn('Cannot update the Android backdrop blur', cause)
        }
      })
      .finally(() => {
        sending = false
        send()
      })
  }
  const update = () => {
    frame = 0
    if (root === null || controller.signal.aborted) {
      return
    }
    const stage = canvas.getBoundingClientRect()
    if (stage.width === 0 || stage.height === 0) {
      return
    }
    const radius = Number.parseFloat(
      getComputedStyle(root).getPropertyValue('--companion-backdrop-blur'),
    )
    const regions = Array.from(root.querySelectorAll<HTMLElement>(SURFACE_SELECTOR))
      .flatMap((element) => readRegion(element, stage))
      .slice(-MAXIMUM_VISIBLE_REGIONS)
    const layout = {radius: radius / stage.width, regions}
    const signature = JSON.stringify(layout)
    if (signature !== previous) {
      previous = signature
      waiting = layout
      send()
    }
  }
  const schedule = () => {
    if (frame === 0 && !controller.signal.aborted) {
      frame = requestAnimationFrame(update)
    }
  }
  const resize = new ResizeObserver(schedule)
  const watchLayout = () => {
    resize.disconnect()
    resize.observe(canvas)
    root
      ?.querySelectorAll(`${SURFACE_SELECTOR}, ${HISTORY_SELECTOR}`)
      .forEach((node) => resize.observe(node))
    schedule()
  }
  const mutations = new MutationObserver(watchLayout)
  if (root !== null) {
    const chat = root.querySelector('[data-chat-backdrop-root]')
    if (chat !== null) {
      mutations.observe(chat, {childList: true, subtree: true})
    }
    const dialog = root.querySelector(`dialog${SURFACE_SELECTOR}`)
    if (dialog !== null) {
      mutations.observe(dialog, {attributeFilter: ['class', 'open']})
    }
    root.addEventListener('scroll', schedule, {capture: true, signal: controller.signal})
    globalThis.visualViewport?.addEventListener('resize', schedule, {signal: controller.signal})
    watchLayout()
  }
  return () => {
    controller.abort()
    cancelAnimationFrame(frame)
    resize.disconnect()
    mutations.disconnect()
  }
}
