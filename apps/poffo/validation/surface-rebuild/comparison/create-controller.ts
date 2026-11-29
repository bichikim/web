import {createPlayback} from './create-playback'
import type {
  ComparisonController,
  CreateControllerOptions,
  RenderResult,
  Values,
  View,
} from './types'
interface ModeRequest {
  resolve(result: RenderResult): void
}
interface CaptureRequest extends ModeRequest {
  readonly frames: readonly number[]
  readonly image: boolean
  ready: boolean
}
/** Latest requests win; displaced callers settle immediately without awaiting stale SDK work. */
export const createController = (options: CreateControllerOptions): ComparisonController => {
  const {models, controls, display, schedule} = options
  const neutral = Object.fromEntries(
    controls.map((control) => [control.target, control.parameter.defaultValue]),
  )
  let values: Values = {}
  let view: View = 'sleeve'
  let physics = false
  let pending: CaptureRequest | undefined
  let modeRequest: ModeRequest | undefined
  let compositionRequested = false
  function apply(next: Values) {
    values = {...neutral, ...next}
    models.forEach((model) => model.apply(values, view))
    display.pose(values, physics)
  }
  function compose() {
    display.compose(view)
    const request = pending
    if (request?.ready && models.every((model, index) => model.frames() > request.frames[index])) {
      pending = undefined
      request.resolve({
        data: request.image ? display.capture() : undefined,
        frames: models.map((model) => model.frames()),
        status: 'rendered',
        values: models.map((model) => model.values()),
      })
    }
  }
  function scheduleComposition() {
    if (!compositionRequested) {
      compositionRequested = true
      schedule(() => {
        compositionRequested = false
        compose()
      })
    }
  }
  function supersedeRender() {
    const previous = pending
    pending = undefined
    previous?.resolve({status: 'superseded'})
  }
  /** Captures the latest requested pose; an overtaken caller resolves with status superseded. */
  function render(next: Values = {}, image = true): Promise<RenderResult> {
    supersedeRender()
    const {promise: result, resolve, reject} = Promise.withResolvers<RenderResult>()
    const request = {frames: models.map((model) => model.frames()), image, ready: false, resolve}
    pending = request
    const fail = (cause: unknown) => {
      if (pending === request) {
        pending = undefined
        reject(cause)
      }
    }
    try {
      apply(next)
      Promise.all(models.map((model) => model.flush())).then((outcomes) => {
        if (pending === request) {
          if (outcomes.every((outcome) => outcome === 'applied')) {
            request.ready = true
            scheduleComposition()
          } else {
            supersedeRender()
          }
        }
      }, fail)
    } catch (cause) {
      fail(cause)
    }
    return result
  }
  async function applyPhysics(request: ModeRequest, enabled: boolean): Promise<RenderResult> {
    const staged: Array<() => void> = []
    for (const model of models) {
      // eslint-disable-next-line no-await-in-loop -- Bound texture preparation and discard an outdated request at each boundary.
      const prepared = await model.preparePhysics(enabled)
      if (modeRequest !== request) {
        return {status: 'superseded'}
      }
      staged.push(prepared)
    }
    physics = enabled
    staged.forEach((commit) => commit())
    return render(values)
  }
  /** Applies only the latest mode after preparation; previous callers resolve as superseded. */
  function setPhysics(enabled: boolean): Promise<RenderResult> {
    playback.stop()
    supersedeRender()
    modeRequest?.resolve({status: 'superseded'})
    const {promise: result, resolve, reject} = Promise.withResolvers<RenderResult>()
    const request = {resolve}
    modeRequest = request
    display.physics(enabled)
    applyPhysics(request, enabled).then(
      (frame) => {
        if (modeRequest === request) {
          modeRequest = undefined
          resolve(frame)
        }
      },
      (cause) => {
        if (modeRequest === request) {
          modeRequest = undefined
          display.physics(physics)
          reject(cause)
        }
      },
    )
    return result
  }
  function setView(next: View): Promise<RenderResult> {
    view = next
    display.view(next)
    return render(values)
  }

  const playback = createPlayback({
    apply(next) {
      supersedeRender()
      apply(next)
    },
    playing: display.playing,
    schedule,
    view: () => view,
  })
  return {
    play: playback.play,
    render,
    requestComposition: scheduleComposition,
    get running() {
      return playback.running
    },
    setPhysics,
    setView,
    get state() {
      return values
    },
    stop: playback.stop,
  }
}
