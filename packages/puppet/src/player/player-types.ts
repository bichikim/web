import type {
  PlayerBufferingInfo,
  PlayerFrameRateLimit,
  PlayerWorkerRuntime,
} from './buffering/types'
import type {PuppetParameterValueMap} from '../deformation'
import type {MotionSoundError} from './audio/motion-sound-loader'
import type {PuppetVowelWeights} from './document'
import type {PuppetFit, PuppetFraming} from './internal/layout-player-root'
import type {PreparedPuppetDocument} from './internal/prepared-document'
import type {PuppetRenderOverride} from './internal/render-overrides'
import type {LookTarget} from './look'
import type {EyeBlinkTiming} from './eye-blink'
import type {RandomSource} from './random'
import type {ParameterBlendStage, PuppetParameterBlend} from './parameter-blends'
import type {PuppetPhysicsOptions} from './physics-options'
import type {MotionEvent, MotionPlayback, MotionPlaybackOptions} from './playback'
import type {PlayerViewCamera} from './view-camera'
import type {ParameterDrag, ParameterDragOptions} from './parameter-drag'
import type {
  PlayerAlphaCapture,
  PlayerRendererChange,
  PlayerRendererConfiguration,
  PlayerRenderingInfo,
  PlayerRenderingOptions,
} from './rendering-options'

/**
 * Commands validate synchronously. With buffering enabled, controls are coalesced and evaluated in
 * the Worker; resolved values, expression and hitTest describe the last displayed frame. Await
 * flushPlayerInputs before reading an applied input. Buffering off retains synchronous evaluation.
 */
export interface Player {
  /** Fits a keyed joint chain to an XY target; unsupported geometry returns undefined. */
  createParameterDrag(options: ParameterDragOptions): ParameterDrag | undefined
  /** Replaces only GPU resources; playback, physics, overrides and the document are retained. */
  configureRenderer(options: PlayerRendererConfiguration): Promise<PlayerRendererChange>
  getRenderingInfo(): PlayerRenderingInfo
  /** Releases external overrides; omitted IDs release all overrides. */
  clearParameterValues(parameterIds?: ReadonlyArray<string>): void
  destroy(): void
  /** The expression fading in or held in the last displayed frame, if any. */
  getExpression(): string | undefined
  getParameterValue(parameterId: string): number | undefined
  /** Returns a snapshot of resolved parameter values used by the last rendered frame. */
  getParameterValues(): PuppetParameterValueMap
  /** Hit area ID under a point in canvas CSS pixels, using the last rendered meshes. */
  hitTest(point: {readonly x: number; readonly y: number}): string | undefined
  /** Topmost painted part under canvas CSS pixels, excluding transparent texels and clipping. */
  pickPart(point: {readonly x: number; readonly y: number}): string | undefined
  /** 지정한 외부 값만 병합하며 다른 입력과 모션 재생은 유지한다. */
  patchParameterValues(values: PuppetParameterValueMap): void
  /** Merges blends in one frame. Stage defaults to before physics; undefined releases only that stage's blends. */
  patchParameterBlends(
    values: Readonly<Record<string, PuppetParameterBlend | undefined>>,
    stage?: ParameterBlendStage,
  ): void
  pause(): void
  play(options?: PlayerPlaybackOptions): void
  playMotion(motionId: string, options?: PlayerPlaybackOptions): boolean
  /** Plays a random motion of `group` (Cubism's random motion); returns its ID. */
  playGroup(group: string, options?: PlayerPlaybackOptions): string | undefined
  redraw(): void
  /** Resizes to the host; a positive finite resolution also updates backing pixels per CSS pixel. */
  resize(resolution?: number): void
  /** Pins the specified parameters to their defaults; omitted IDs reset all parameters. */
  resetParameters(parameterIds?: ReadonlyArray<string>): void
  /** Removes inertia at the current input pose without changing timeline time. */
  resetPhysics(): void
  /** Releases interaction blends into authored physics at the displayed pose; returns handled IDs. Disabled inertia leaves them untouched. */
  releaseParameterPhysics(parameterIds: ReadonlyArray<string>): ReadonlyArray<string>
  /** Clears retained motion values for the specified parameters; omitted clears all motion history. */
  resetMotionHistory(parameterIds?: ReadonlyArray<string>): void
  resume(): void
  seek(time: number): void
  /** Cross-fades to an expression; omitted IDs fade the current one out. Unknown IDs return false. */
  setExpression(expressionId?: string): boolean
  /** Sets an independently fading expression layer; omitted expression releases only this layer. Unknown expressions return false. */
  setExpressionLayer(layerId: string, expressionId?: string): boolean
  /** 여러 표정을 독립적으로 페이드한다. 빈 목록은 모두 해제하며 모르는 ID는 변경 없이 거부한다. */
  setExpressions(expressionIds: ReadonlyArray<string>): boolean
  /** Breathes with the document's `breath` parameters, added after motions and before physics. */
  setBreath(enabled: boolean): void
  /**
   * Where the document's `look` parameters look, `-1..1` (x right, y up); the look point follows
   * with limited speed. Omitted returns it to the center.
   */
  setLookTarget(target?: LookTarget): void
  /** Blinks the eye-blink role parameters automatically while no selected motion plays. */
  setEyeBlink(enabled: boolean): void
  /**
   * Seconds between blinks on average (each gap is random up to twice it) and of each blink
   * phase (Cubism's blinking interval and settings); omitted values use the defaults and no
   * argument restores them. A value that is not positive and finite returns false and changes
   * nothing. The blink already scheduled keeps its time.
   */
  setEyeBlinkTiming(timing?: Partial<EyeBlinkTiming>): boolean
  /** Fits or fills the screen uniformly without changing playback or the document. */
  setFit(fit: PuppetFit): void
  /** Adds a mouth level to the lip-sync role parameters after physics; omitted stops. */
  setLipSync(level?: number): void
  /**
   * Scales every part's opacity, limited to 0..1; motions' model opacity tracks start from it.
   * Non-finite values change nothing.
   */
  setModelOpacity(opacity: number): void
  /**
   * Overrides a scene group's own opacity and its parts' colors (Cubism's part overrides); `undefined`
   * clears it. Unknown IDs return false.
   */
  setGroupOverride(groupId: string, override?: PuppetRenderOverride): boolean
  /** Overrides a part's opacity, colors and culling; `undefined` clears it. Unknown IDs return false. */
  setPartOverride(partId: string, override?: PuppetRenderOverride): boolean
  /** Shows this document point and zoom instead of fitting the document. */
  setViewCamera(camera: PlayerViewCamera): void
  /**
   * Vowel weights, such as `analyzeVowels` results, that blend the document's mouth shapes
   * after physics. Shown weights follow with the shapes' smoothing; omitted fades them out.
   */
  setVowelWeights(weights?: Partial<PuppetVowelWeights>): void
  setMotion(motionId: string): boolean
  /** Updates one external override without replacing other overrides. */
  setParameterValue(parameterId: string, value: number): boolean
  /**
   * Overwrites, adds to or multiplies a parameter's value after motions and expressions, by a
   * weight (Cubism's parameter operations), until cleared with no blend; look, breath and
   * physics follow. Unknown IDs, unknown modes and non-finite numbers return false.
   */
  setParameterBlend(parameterId: string, blend?: PuppetParameterBlend): boolean
  /** Replaces the external override map; unknown IDs are ignored. */
  setParameterValues(values: PuppetParameterValueMap): void
  setPlaybackSpeed(speed: number): void
  /**
   * Replaces the document's chain gravity and wind (Cubism's physics options); omitted values
   * keep the document's and no argument restores it. Zero gravity disables the chain pull.
   * Non-finite vectors return false and change nothing.
   */
  setPhysicsOptions(options?: PuppetPhysicsOptions): boolean
  /** Enables inertia; when disabled, physics outputs follow their static input equilibrium. */
  setPhysicsPreview(enabled: boolean): void
  /** Starts an independent playback; missing motions return undefined. */
  startMotion(motionId: string, options?: MotionPlaybackOptions): MotionPlayback | undefined
  /** Removes all motion contributions and resets the selected motion's time. */
  stop(): void
  /** Replaces the document and optional parameter overrides in one frame. */
  updateDocument(
    document: PreparedPuppetDocument,
    parameterValues?: PuppetParameterValueMap,
  ): boolean
}

export interface PlayerPlaybackOptions {
  readonly loop?: boolean
  readonly onComplete?: () => void
  readonly speed?: number
}

export interface PlayerFrame {
  readonly duration: number
  readonly motionId: string | null
  readonly time: number
}

export interface PlayerCreationOptions {
  /** Optional asynchronous sampling of resident wgpu frame alpha. */
  readonly alphaCapture?: PlayerAlphaCapture | undefined
  /** Uniform sizing within the screen; omitted to show the whole framed rectangle. */
  readonly fit?: PuppetFit
  /** Enables up to three predicted frames; omitted, retain the original synchronous rendering path. */
  readonly buffering?: boolean
  /** Maximum animation frames per second. Omitted, follow display cadence and allow predictions. */
  readonly maximumFrameRate?: number
  /** Upper FPS for predicted playback, read before each prediction. Omitted, follows the display. */
  readonly bufferedFrameRateLimit?: PlayerFrameRateLimit | undefined
  /** Rust playback evaluates rendered parts and their mask and Glue dependencies in scenes without offscreen layers. Omitted, evaluates all parts. */
  readonly renderGeometryOnly?: boolean
  /** Numeric playback runtime when buffering is enabled; omitted, retain JavaScript orchestration. */
  readonly workerRuntime?: PlayerWorkerRuntime
  /** Reports requested and actual buffering status; omitted, use getPlayerBufferingInfo to query it. */
  readonly onBufferingChange?: (info: PlayerBufferingInfo) => void
  /** Whether the shared external renderer is active. Omitted, render callbacks are always active. */
  readonly externalRendering?: () => boolean
  readonly canvas: HTMLCanvasElement
  readonly document: PreparedPuppetDocument
  /** View to apply before the renderer presents any frame. A callback reads the latest view after initialization. */
  readonly initialViewCamera?: PlayerViewCamera | (() => PlayerViewCamera | undefined) | undefined
  readonly motionId?: string
  /** Reports asynchronous GPU failures; omitted, pending flush/presentation rejects. */
  readonly onRenderError?: (cause: Error) => void
  readonly onAfterRender?: (() => void) | undefined
  readonly onBeforeRender?: () => void
  readonly onFrame?: (frame: PlayerFrame) => void
  /** Called after a rendered frame for each motion event its playbacks passed, in order. */
  readonly onMotionEvent?: (event: MotionEvent) => void
  /** Called for each motion sound that cannot be fetched or decoded; it stays silent. */
  readonly onSoundError?: (error: MotionSoundError) => void
  readonly parameterValues?: PuppetParameterValueMap
  readonly physicsPreview?: boolean
  /** Custom blink and motion randomness; when supplied, retain synchronous evaluation. */
  readonly random?: RandomSource
  /** Seed for reproducible blinks and motion choices; omitted, sample a seed once at creation. */
  readonly randomSeed?: number
  readonly resolution?: number
  readonly resizeTo?: HTMLElement
  /**
   * Where motion sounds play, such as an `AudioContext`'s destination (resumed after a user
   * gesture). Without it motion sounds only drive the mouth.
   */
  readonly soundDestination?: AudioNode
  /**
   * What the screen shows: the document's `layout` rectangle (the default, the whole viewport
   * when it has none) or always the whole viewport, as an editor does.
   */
  readonly framing?: PuppetFraming
  readonly viewportPadding?: number
}

export interface CreatePlayerOptions extends PlayerCreationOptions, PlayerRenderingOptions {}
