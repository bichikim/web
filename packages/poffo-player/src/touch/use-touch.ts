import {startTouchAnimation} from './start-touch-animation'
import {tapOffsets} from './tap-offsets'
import {dragOffsets} from './drag-offsets'
import {type Accessor, createEffect, createMemo, onCleanup} from 'solid-js'
import {snapshotTouchSettings} from './snapshot-touch-settings'
import type {PuppetParameterBlend} from '@winter-love/puppet/player'
import {createTouchSession, type TouchPlayer, type TouchSession} from './create-touch-session'
import type {PoffoTouch} from './settings'
import {
  TOUCH_DRAG_THRESHOLD,
  type TouchHandlers,
  type TouchParameter,
  type TouchPoint,
} from './types'
import {canvasPoint} from './canvas-point'

interface UseTouchOptions {
  readonly canvas: Accessor<HTMLCanvasElement | null>
  readonly player: Accessor<TouchPlayer | null>
  readonly parameters: Accessor<readonly TouchParameter[]>
  readonly options: Accessor<PoffoTouch | undefined>
}
type TouchOffsets = Readonly<Record<string, number>>
const additiveBlends = (values: TouchOffsets): Readonly<Record<string, PuppetParameterBlend>> =>
  Object.fromEntries(Object.entries(values).map(([id, value]) => [id, {mode: 'add', value}]))

const releaseOffsets = (
  configuration: PoffoTouch,
  offsets: TouchOffsets,
  player: TouchPlayer | null,
) => {
  const targets = Object.keys(offsets).filter(
    (id) => configuration.parameters?.[id]?.releaseMode === undefined,
  )
  if (targets.length === 0 || player === null) {
    return offsets
  }
  const physical = new Set(player.releaseParameterPhysics(targets))
  return Object.fromEntries(Object.entries(offsets).filter(([id]) => !physical.has(id)))
}

const springParameters = (configuration: PoffoTouch, offsets: TouchOffsets) =>
  new Set(
    Object.keys(offsets).filter((id) => configuration.parameters?.[id]?.releaseMode === 'spring'),
  )

/** Adds transient touch offsets without replacing tracking, speech, or animation inputs. */
export const useTouch = (options: UseTouchOptions): TouchHandlers => {
  const settings = createMemo(() => snapshotTouchSettings(options.options()))
  let session: TouchSession | null = null
  let owner: ReturnType<UseTouchOptions['player']> = null
  let offsets: TouchOffsets = {}
  let stopAnimation: (() => void) | undefined
  const write = (values: TouchOffsets) => {
    offsets = values
    owner?.patchParameterBlends(additiveBlends(values), 'interaction')
  }
  const clear = () => {
    stopAnimation?.()
    stopAnimation = undefined
    if (Object.keys(offsets).length > 0) {
      owner?.patchParameterBlends(
        Object.fromEntries(Object.keys(offsets).map((id) => [id, undefined])),
        'interaction',
      )
    }
    offsets = {}
    owner = null
  }
  const cancel = () => {
    session?.joints?.cancel()
    session = null
    clear()
  }
  const release = (configuration: PoffoTouch) => {
    offsets = releaseOffsets(configuration, offsets, owner)
    return offsets
  }
  const animate = (values: TouchOffsets, configuration: PoffoTouch, pulse: boolean) => {
    stopAnimation = startTouchAnimation({
      duration: configuration.returnDuration,
      onComplete: clear,
      onFrame: write,
      onPeak: pulse ? () => release(configuration) : undefined,
      pulse,
      springParameters: pulse ? undefined : springParameters(configuration, values),
      values,
    })
  }
  const start: TouchHandlers['start'] = (event, startOptions) => {
    const configuration = settings()
    const player = options.player()
    const canvas = options.canvas()
    if (
      !configuration?.enabled ||
      (!configuration.click && !configuration.drag) ||
      player === null ||
      canvas === null ||
      event.button !== 0 ||
      event.ctrlKey
    ) {
      return
    }
    cancel()
    const current = createTouchSession({
      canvas,
      offsets: () => offsets,
      parameters: options.parameters(),
      player,
      point: {x: event.clientX, y: event.clientY},
      pointerId: event.pointerId,
      settings: configuration,
      write,
    })
    if (current === null) {
      return
    }
    owner = player
    session = current
    if (startOptions?.capturePointer !== false) {
      canvas.setPointerCapture(event.pointerId)
      event.preventDefault()
    }
  }
  const move = (event: PointerEvent) => {
    const current = session
    if (current === null || current.pointerId !== event.pointerId) {
      return
    }
    const point = {x: event.clientX, y: event.clientY}
    const dragged =
      current.dragged ||
      Math.hypot(point.x - current.origin.x, point.y - current.origin.y) > TOUCH_DRAG_THRESHOLD
    if (!dragged) {
      return
    }
    current.dragged = true
    if (current.settings.drag) {
      if (current.joints === undefined) {
        write(
          dragOffsets({
            offsets,
            parameters: current.parameters,
            point,
            previous: current.previous,
            settings: current.settings,
            shift: event.shiftKey,
          }),
        )
      } else {
        current.joints.move(canvasPoint(current.canvas, point))
      }
    }
    current.previous = point
  }
  const finish = (event: PointerEvent) => {
    const current = session
    if (current === null || current.pointerId !== event.pointerId) {
      return
    }
    move(event)
    current.joints?.cancel()
    session = null
    if (current.dragged) {
      release(current.settings)
      if (Object.keys(offsets).length > 0) {
        animate(offsets, current.settings, false)
      } else {
        clear()
      }
    } else if (current.settings.click) {
      const values = tapOffsets({
        parameters: current.parameters,
        settings: current.settings,
        values: owner?.getParameterValues() ?? {},
      })
      animate(values, current.settings, true)
    } else {
      clear()
    }
  }
  createEffect(() => {
    options.player()
    settings()
    options.parameters()
    cancel()
  })
  onCleanup(cancel)
  const lostCapture = () => {
    if (session !== null) {
      cancel()
    }
  }
  return {cancel, finish, lostCapture, move, start}
}
