import {type Accessor, createEffect, createSignal, onCleanup} from 'solid-js'
import {createPlayer, type Player} from '@winter-love/puppet/player'
import type {MouthPose} from '../character-speech/types'
import {connectCharacterBlink} from './blink'
import {getCharacterLook} from './get-character-look'
import {connectCharacterLook} from './look'
import {createPartHitTest} from './create-part-hit-test'
import geometry from '../../data/character-look.json'
import type {CharacterHitTest, CharacterPoint} from './types'
import {loadCharacterDocument} from './model'

export * from './blink'
export * from './create-canvas-hit-test'
export * from './create-part-hit-test'
export * from './get-character-look'
export * from './look'
export * from './types'

interface CharacterPreviewOptions {
  readonly canvas: Accessor<HTMLCanvasElement | null>
  readonly coatOff?: Accessor<boolean>
  readonly expressionId?: Accessor<string | null>
  readonly motionId?: Accessor<string>
  readonly mouth?: Accessor<MouthPose | null>
  readonly playing: Accessor<boolean>
  readonly onReady?: () => void
  readonly onError?: () => void
}

const createReadyNotice = (onReady: (() => void) | undefined, signal: AbortSignal) => {
  let rendered = false
  let connected = false
  let notified = false
  const report = () => {
    if (rendered && connected && !notified && !signal.aborted) {
      notified = true
      onReady?.()
    }
  }
  return {
    connect() {
      connected = true
      report()
    },
    render() {
      rendered = true
      report()
    },
  }
}

export const useCharacterPreview = (options: CharacterPreviewOptions) => {
  const RESOLUTION_LIMIT = 1.5
  const RENDER_SCALE = 1.5
  const [look, setLook] = createSignal<ReturnType<typeof connectCharacterLook> | null>(null)
  const [player, setPlayer] = createSignal<Player | null>(null)
  let hitTest: CharacterHitTest | null = null
  createEffect(() => {
    const canvas = options.canvas()
    if (canvas === null) {
      return
    }
    const view = canvas.ownerDocument.defaultView
    const requestedWorker = new URLSearchParams(view?.location.search).get('worker')
    const android = /\bAndroid\b/iu.test(view?.navigator.userAgent ?? '')
    const defaultWorker = android ? 'javascript' : 'rust'
    const workerRuntime =
      requestedWorker === 'javascript' || requestedWorker === 'rust'
        ? requestedWorker
        : defaultWorker
    const cancellation = new AbortController()
    let active: Player | null = null
    let gaze: ReturnType<typeof connectCharacterLook> | null = null
    const load = async () => {
      const document = await loadCharacterDocument(cancellation.signal)
      if (cancellation.signal.aborted) {
        return
      }
      const ready = createReadyNotice(options.onReady, cancellation.signal)
      const created = await createPlayer({
        buffering: true,
        canvas,
        document,
        framing: 'viewport',
        onFrame: ready.render,
        renderGeometryOnly: true,
        resolution: Math.min(devicePixelRatio, RESOLUTION_LIMIT) * RENDER_SCALE,
        workerGeometry: android && workerRuntime === 'rust' ? 'cpu' : undefined,
        workerRuntime,
      })
      if (cancellation.signal.aborted) {
        created.destroy()
        return
      }
      active = created
      gaze = connectCharacterLook({
        frames: {
          cancel: (handle) => cancelAnimationFrame(handle),
          request: (callback) => requestAnimationFrame(callback),
        },
        parameters: document.parameters ?? [],
        player: created,
      })
      setLook(gaze)
      hitTest = createPartHitTest({canvas, player: created})
      created.setEyeBlink(false)
      created.setBreath(true)
      created.setPhysicsPreview(true)
      setPlayer(created)
      ready.connect()
    }
    load().catch((cause: unknown) => {
      if (!cancellation.signal.aborted) {
        console.error('Character preview failed', cause)
        options.onError?.()
      }
    })
    onCleanup(() => {
      cancellation.abort()
      setLook(null)
      gaze?.release()
      hitTest = null
      setPlayer(null)
      active?.destroy()
    })
  })
  createEffect(() => {
    const active = player()
    const motionId = options.motionId?.() ?? 'Idle:0'
    active?.setMotion(motionId)
  })
  createEffect(() => {
    const active = player()
    const expressionId = options.expressionId?.() ?? null
    active?.setExpression(expressionId ?? undefined)
  })
  createEffect(() => {
    player()?.setExpressionLayer('outfit', options.coatOff?.() ? '외투 벗기' : undefined)
  })
  createEffect(() => {
    const active = player()
    if (options.playing()) {
      active?.resume()
    } else {
      active?.pause()
    }
  })
  createEffect(() => {
    const active = player()
    if (active !== null && options.playing()) {
      onCleanup(
        connectCharacterBlink({
          frames: {
            cancel: (handle) => cancelAnimationFrame(handle),
            request: (callback) => requestAnimationFrame(callback),
          },
          player: active,
          random: () => Math.random(),
        }),
      )
    }
  })
  createEffect(() => {
    const active = player()
    const mouth = options.mouth?.() ?? null
    if (mouth === null) {
      active?.clearParameterValues(['ParamMouthOpenY', 'ParamMouthForm'])
    } else {
      active?.patchParameterValues({ParamMouthForm: mouth.form, ParamMouthOpenY: mouth.open})
    }
  })
  const lookAt = (pointer?: {readonly x: number; readonly y: number}) => {
    const canvas = options.canvas()
    const gaze = look()
    if (pointer === undefined || canvas === null) {
      gaze?.release()
      return
    }
    gaze?.follow(
      getCharacterLook({
        bounds: canvas.getBoundingClientRect(),
        miniature: player()?.getParameterValue(geometry.miniatureParameter),
        pointer,
      }),
    )
  }
  return {
    hitTest: (point: CharacterPoint) => hitTest?.(point) ?? false,
    lookAt,
    resize: () => player()?.resize(),
  }
}
