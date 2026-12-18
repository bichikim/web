import {modelTouchParameters} from './touch/model-touch-parameters'
import type {TouchHandlers} from './touch/types'
import {useTouch} from './touch/use-touch'
import {type Accessor, createEffect, createMemo, createSignal, onCleanup, untrack} from 'solid-js'
import type {
  CreatePlayerOptions,
  Player,
  PlayerAlphaCapture,
  PlayerRenderingOptions,
  PoffoDecodeLimits,
  PreparedPuppetDocument,
} from '@winter-love/puppet/player'
import {
  type PuppetAssetSource,
  type PuppetDocumentSource,
  usePuppetDocument,
} from './use-puppet-document'
import {type TrackingInput, useTracking} from './tracking/use-tracking'
import {modelParameters} from './tracking/model-parameters'
import type {FacePosition} from '@winter-love/vision-tracking'
import type {CameraSurface, TrackingParameter} from './tracking/types'
import type {
  ParameterSource,
  PoffoDisplayOptions,
  PoffoLipSyncControls,
  PoffoMotionControls,
  PoffoTouchControls,
} from './types'
import {useLipSync} from './lipsync/use-lipsync'
import type {SubscribeLipSync} from './lipsync/channel'
import type {PoffoTracking, PoffoTrackingBindings, PoffoTrackingOptions} from './tracking/settings'

export interface UsePoffoPlayerProps
  extends PoffoDisplayOptions, PoffoMotionControls, PoffoLipSyncControls, PoffoTouchControls {
  readonly openNativePlayer?:
    | ((options: CreatePlayerOptions, signal: AbortSignal) => Promise<Player | null | undefined>)
    | undefined
  readonly selectBrowserPresentation?:
    | ((context: BrowserPresentationContext) => BrowserPresentation)
    | undefined
  readonly trackingInput?: TrackingInput | undefined
  readonly subscribeLipSync?: SubscribeLipSync | undefined
  readonly connectAdditionalInputs?: (inputs: PlayerInputs) => void
  /** Overrides GPU backend selection for a host with already known renderer constraints. */
  readonly browserRenderer?: BrowserPresentation['renderer']
  /** Uses the host's chosen antialiasing; omission retains the renderer default. */
  readonly antialiasing?: CreatePlayerOptions['antialiasing']
  /** Upper rate for predicted playback, in frames per second. Omitted, follows the display. */
  readonly bufferedFrameRateLimit?: CreatePlayerOptions['bufferedFrameRateLimit']
  readonly initialViewCamera?: CreatePlayerOptions['initialViewCamera']
  readonly canvas: Accessor<HTMLCanvasElement | null>
  readonly assetId: Accessor<string | null>
  readonly load: (id: string) => Promise<PuppetAssetSource>
  readonly binaryTextures?: boolean
  readonly documentLimits?: PoffoDecodeLimits | undefined
  /** Enables desktop widget source preparation. */
  readonly desktopWidget?: boolean | undefined
  readonly maximumFrameRate?: number
  readonly onError: (error: unknown) => void
  readonly onAfterRender?: () => void
  /** Optional receiver for a native widget's click-through alpha samples. */
  readonly alphaCapture?: PlayerAlphaCapture | undefined
  /** Local device camera input and pointer events, without desktop window subscriptions. */
  readonly localFace?: Accessor<FacePosition | null>
  readonly cameraSurface?: Accessor<CameraSurface | undefined>
  readonly tracking?: Accessor<PoffoTracking | undefined>
  readonly trackingBindings?: Accessor<PoffoTrackingBindings | undefined>
  readonly trackingOptions?: Accessor<PoffoTrackingOptions | undefined>
}
export interface PuppetControls extends TouchHandlers, ParameterSource {
  readonly nativeSurface?: Accessor<ReturnType<Player['getRenderingInfo']>['nativeSurface']>
  /** Changes after asset preparation or renderer recovery so the player receives a fresh Canvas. */
  readonly canvasKey: Accessor<object>
  /** True only after the requested asset's configured first frame has been submitted. */
  readonly ready: Accessor<boolean>
  /** Whether the active renderer delivers requested alpha samples. */
  readonly capturesAlpha?: Accessor<boolean>
  /** Whether the active renderer can publish hit masks in the Mac app. */
  readonly nativeAlpha?: Accessor<boolean>
}

const followMotion = (
  player: Accessor<Player | null>,
  document: Accessor<PreparedPuppetDocument | null>,
  motionId: Accessor<string | null | undefined>,
) => {
  const selection = createMemo(motionId)
  createEffect(() => {
    const active = player()
    const selected = selection()
    if (active === null) {
      return
    }
    const motion = selected === undefined ? untrack(() => document()?.motions[0]?.id) : selected
    if (motion === null || motion === undefined || !active.playMotion(motion, {loop: true})) {
      active.stop()
    }
  })
}

export interface BrowserPresentation extends Pick<
  PlayerRenderingOptions,
  'geometryEvaluation' | 'gpuPresentation'
> {
  readonly renderer: 'wgpu' | 'pixi' | 'pixi-webgl'
}

export interface BrowserPresentationContext {
  readonly canvas: HTMLCanvasElement
  readonly nativeFailed: boolean
  readonly retrying: boolean
}

export interface PlayerInputs {
  readonly player: Accessor<Player | null>
  readonly document: Accessor<PreparedPuppetDocument | null>
  readonly parameters: Accessor<readonly TrackingParameter[]>
}

interface RendererRetry {
  readonly asset: object
  readonly cause: unknown
  readonly next: 'bitmap' | 'pixi'
}

const usePuppetPresentation = (
  props: Pick<
    UsePoffoPlayerProps,
    'browserRenderer' | 'selectBrowserPresentation' | 'onAfterRender' | 'onError'
  >,
  asset: Accessor<object>,
) => {
  const [failure, setFailure] = createSignal<RendererRetry | null>(null)
  const retry = createMemo(() => {
    const current = failure()
    return current?.asset === asset() ? current : null
  })
  return {
    canvasKey: createMemo(() => retry() ?? asset()),
    choose(canvas: HTMLCanvasElement, nativeFailed: boolean): BrowserPresentation {
      const previous = retry()
      if (previous?.next === 'pixi') {
        return {renderer: props.onAfterRender === undefined ? 'pixi' : 'pixi-webgl'}
      }
      if (props.browserRenderer !== undefined) {
        return {renderer: props.browserRenderer}
      }
      return (
        props.selectBrowserPresentation?.({canvas, nativeFailed, retrying: previous !== null}) ?? {
          renderer: 'pixi-webgl',
        }
      )
    },
    handleFailure(
      presentation: BrowserPresentation | undefined,
      ready: boolean,
      cause: unknown,
      native: boolean,
    ) {
      const previous = retry()
      const error =
        previous === null
          ? cause
          : new AggregateError([previous.cause, cause], 'Browser widget rendering failed')
      if (native && previous === null) {
        console.warn('Puppet native renderer stopped; recreating the browser player.', cause)
        setFailure({asset: asset(), cause: error, next: 'pixi'})
        return
      }
      if (
        presentation?.renderer === 'wgpu' &&
        (presentation.gpuPresentation === 'worker-canvas' || !ready)
      ) {
        const next = presentation.gpuPresentation === 'worker-canvas' ? 'bitmap' : 'pixi'
        // A used or transferred Canvas cannot change its context type.
        if (previous?.next !== next) {
          setFailure({asset: asset(), cause: error, next})
        }
        return
      }
      props.onError(error)
    },
    retry,
  }
}

const observePlayerSize = (
  active: Accessor<Player | null>,
  canvas: Accessor<HTMLCanvasElement | null>,
) => {
  createEffect(() => {
    const player = active()
    const container = canvas()?.parentElement
    if (
      player === null ||
      container === null ||
      container === undefined ||
      typeof globalThis.ResizeObserver === 'undefined'
    ) {
      return
    }
    const observer = new globalThis.ResizeObserver(() => player.resize())
    observer.observe(container)
    onCleanup(() => observer.disconnect())
  })
}

const observeInitialFrame = (
  signal: AbortSignal,
  initial: () => void,
  afterRender: (() => void) | undefined,
) => {
  let observed = false
  return () => {
    if (!observed && !signal.aborted) {
      observed = true
      initial()
    }
    afterRender?.()
  }
}

const usePlayerReadiness = (source: PuppetDocumentSource, active: Accessor<Player | null>) => {
  const [rendered, setRendered] = createSignal<PreparedPuppetDocument | null>(null)
  const [receivedFrame, setReceivedFrame] = createSignal(false)
  const ready = createMemo(
    () =>
      source.ready() &&
      active() !== null &&
      rendered() === source.document() &&
      (active()?.getRenderingInfo().nativeSurface !== 'android' || receivedFrame()),
  )
  return {ready, setReceivedFrame, setRendered}
}

export const usePoffoPlayer = (props: UsePoffoPlayerProps): PuppetControls => {
  const source = usePuppetDocument(props)
  const {document} = source
  const presentation = usePuppetPresentation(props, () => document() ?? source)
  const [active, setActive] = createSignal<Player | null>(null)
  const nativeSurfaceKind = () => active()?.getRenderingInfo().nativeSurface
  createEffect(() => active()?.setFit(props.fit?.() ?? 'contain'))
  const {ready, setReceivedFrame, setRendered} = usePlayerReadiness(source, active)
  const renderingInfo = () =>
    props.alphaCapture === undefined ? undefined : active()?.getRenderingInfo()
  const [parameters, setParameters] = createSignal<readonly TrackingParameter[]>([])
  const documentParameters = createMemo(() => modelParameters(document() ?? {}))
  const touchParameters = createMemo(() =>
    document() === null ? [] : modelTouchParameters(document()!),
  )
  const touch = useTouch({
    canvas: props.canvas,
    options: () => props.touch?.(),
    parameters: touchParameters,
    player: active,
  })
  followMotion(active, document, () => props.motionId?.())
  useTracking({
    bindings: () => props.trackingBindings?.(),
    cameraSurface: () => props.cameraSurface?.(),
    canvas: props.canvas,
    ...(props.localFace === undefined ? {} : {localFace: props.localFace}),
    mode: () => props.tracking?.() ?? 'off',
    onError: props.onError,
    options: () => props.trackingOptions?.(),
    parameters,
    player: active,
    trackingInput: props.trackingInput,
  })
  useLipSync({
    options: () => props.lipsync?.(),
    parameters,
    player: active,
    subscribe: props.subscribeLipSync,
    widgetId: () => props.lipsyncId?.(),
  })
  props.connectAdditionalInputs?.({document, parameters, player: active})
  observePlayerSize(active, () => props.canvas())
  createEffect(() => {
    const canvas = props.canvas()
    const prepared = document()
    if (canvas === null || prepared === null) {
      return
    }
    const cancellation = new AbortController()
    let player: Player | null = null
    let mode: BrowserPresentation | undefined
    let initialized = false
    let nativeSurface = false
    const handleRenderError = (cause: unknown) =>
      cancellation.signal.aborted
        ? undefined
        : presentation.handleFailure(mode, initialized, cause, nativeSurface)
    const start = async () => {
      const {configurePlayerBuffering, createPlayer, flushPlayerInputs} =
        await import('@winter-love/puppet/player')
      if (cancellation.signal.aborted) {
        return
      }
      // A hidden WebKit surface cannot submit a buffered frame until it becomes visible.
      const buffering = canvas.ownerDocument.visibilityState !== 'hidden'
      const options = {
        alphaCapture: props.alphaCapture,
        antialiasing: props.antialiasing,
        bufferedFrameRateLimit: props.bufferedFrameRateLimit,
        buffering,
        canvas,
        document: prepared,
        fit: untrack(() => props.fit?.()),
        initialViewCamera: props.initialViewCamera,
        ...(props.maximumFrameRate === undefined ? {} : {maximumFrameRate: props.maximumFrameRate}),
        onAfterRender: observeInitialFrame(
          cancellation.signal,
          () => setReceivedFrame(true),
          props.onAfterRender,
        ),
        onRenderError: handleRenderError,
        renderGeometryOnly: true,
        workerRuntime: 'rust',
      } satisfies CreatePlayerOptions
      const native =
        presentation.retry() === null
          ? await props.openNativePlayer?.(options, cancellation.signal)
          : undefined
      nativeSurface = native?.getRenderingInfo().nativeSurface === 'android'
      if (cancellation.signal.aborted) {
        native?.destroy()
        return
      }
      mode = native ? undefined : presentation.choose(canvas, native === null)
      const created = native ?? (await createPlayer({...options, ...mode}))
      if (cancellation.signal.aborted) {
        created.destroy()
        return
      }
      player = created
      setParameters(documentParameters())
      created.play({loop: true})
      setActive(created)
      props.onMotions?.(prepared.motions.map((motion) => motion.id))
      const completed = await flushPlayerInputs(created)
      if (cancellation.signal.aborted) {
        return
      }
      switch (completed) {
        case 'applied':
        case 'unavailable':
          initialized = true
          if (!buffering) {
            created.redraw()
          }
          setRendered(prepared)
          if (!buffering) {
            await configurePlayerBuffering(created, {enabled: true})
          }
          break
        case 'destroyed':
        case 'superseded':
          break
        default:
          throw new Error(`Unknown player input result: ${completed satisfies never}`)
      }
    }
    start().catch(handleRenderError)
    onCleanup(() => {
      cancellation.abort()
      setRendered(null)
      setReceivedFrame(false)
      setActive(null)
      player?.destroy()
    })
  })
  return {
    ...touch,
    canvasKey: presentation.canvasKey,
    capturesAlpha: () => renderingInfo()?.runtime === 'wgpu',
    error: () => (source.failed() ? '파라미터를 불러올 수 없어요.' : null),
    loading: source.loading,
    nativeAlpha: () => renderingInfo()?.nativeSurface === 'metal',
    nativeSurface: nativeSurfaceKind,
    parameters: () => (source.ready() ? documentParameters() : []),
    ready,
    touchParameters: () => (source.ready() ? touchParameters() : []),
  }
}
