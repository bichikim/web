import {type Accessor, createEffect, onCleanup} from 'solid-js'
import type {Player} from '@winter-love/puppet/player'
import {
  DEFAULT_TRACKING_OPTIONS,
  type PoffoTracking,
  type PoffoTrackingBindings,
  type PoffoTrackingOptions,
} from '@winter-love/wallpaper/settings/tracking'
import {
  createTrackingCenters,
  createTrackingParameters,
  resolveTrackingParameter,
} from './parameters'
import type {FacePosition, TrackingPoint} from '@winter-love/vision-tracking'
import type {CameraSurface, CursorPosition, TrackingParameter, TrackingViewport} from './types'
import {cameraTrackingPoints} from './camera-points'
import {canvasCameraSurface} from './canvas-camera-surface'
import {createTrackingBlends} from './blends'
import {createCursorTarget} from './cursor-target'
import {createTrackingFollower} from './create-tracking-follower'

export interface TrackingConnection {
  readonly mode: Exclude<PoffoTracking, 'off'>
  readonly camera: (point: FacePosition) => void
  readonly cursor: (position: CursorPosition) => void
  readonly onError: (cause: unknown) => void
}

export interface TrackingInput {
  readonly viewport: Accessor<TrackingViewport | null>
  readonly connect: (connection: TrackingConnection) => () => void
}

export interface UseTrackingProps {
  readonly mode: Accessor<PoffoTracking>
  readonly trackingInput?: TrackingInput | undefined
  /** Optional camera observations from the same view as the canvas. */
  readonly localFace?: Accessor<FacePosition | null>
  readonly bindings: Accessor<PoffoTrackingBindings | undefined>
  readonly cameraSurface?: Accessor<CameraSurface | undefined>
  readonly options?: Accessor<PoffoTrackingOptions | undefined>
  readonly player: Accessor<Player | null>
  readonly parameters: Accessor<readonly TrackingParameter[]>
  readonly canvas: Accessor<HTMLCanvasElement | null>
  readonly onError: (cause: unknown) => void
}

const followLocalCamera = (
  face: Accessor<FacePosition | null> | undefined,
  mode: PoffoTracking,
  camera: (point: FacePosition) => void,
) => {
  if (face !== undefined && mode !== 'cursor') {
    createEffect(() => {
      const point = face()
      if (point !== null) {
        camera(point)
      }
    })
  }
}

const followBrowserPointer = (
  mode: TrackingConnection['mode'],
  cursor: TrackingConnection['cursor'],
) => {
  if (mode !== 'cursor') {
    return undefined
  }
  const move = (event: PointerEvent) =>
    cursor({height: innerHeight, width: innerWidth, x: event.clientX, y: event.clientY})
  globalThis.addEventListener('pointermove', move)
  return () => globalThis.removeEventListener('pointermove', move)
}

export const useTracking = (props: UseTrackingProps) => {
  createEffect(() => {
    const mode = props.mode()
    const player = props.player()
    const canvas = props.canvas()
    const options = props.options?.()
    const reference = props.cameraSurface?.()
    const parameters = props.parameters()
    const bindings = props.bindings()
    const source = mode === 'off' ? 'camera' : mode
    const map = createTrackingParameters(parameters, bindings, options, source)
    if (player === null) {
      return
    }
    const blend = createTrackingBlends(parameters, bindings)
    const apply = (values: Readonly<Record<string, number>>) =>
      player.patchParameterBlends(blend(values))
    const release = (ids: readonly string[]) =>
      player.patchParameterBlends(Object.fromEntries(ids.map((id) => [id, undefined])))
    const centers = createTrackingCenters(parameters, bindings, options)
    const centerIds = Object.keys(centers)
    if (centerIds.length > 0) {
      apply(centers)
    }
    if (mode === 'off' || canvas === null) {
      if (centerIds.length > 0) {
        onCleanup(() => release(centerIds))
      }
      return
    }
    const parameterIds = Object.keys(map({x: 0, y: 0}))
    if (parameterIds.length === 0) {
      return
    }
    let origin: TrackingPoint = {x: 0, y: 0}
    const follower = createTrackingFollower({
      body:
        resolveTrackingParameter(parameters, 'bodyX', bindings?.bodyX?.parameterId) !== undefined,
      bodySpeed: options?.bodyFollowSpeed ?? DEFAULT_TRACKING_OPTIONS.bodyFollowSpeed,
      eyeSpeed: options?.eyeFollowSpeed ?? DEFAULT_TRACKING_OPTIONS.eyeFollowSpeed,
      headSpeed: options?.headFollowSpeed ?? DEFAULT_TRACKING_OPTIONS.headFollowSpeed,
      onChange: (head, body, eyes) => apply(map(head, origin, body, eyes)),
    })
    const cursor = (position: CursorPosition) => {
      const surface = {
        bounds: canvas.getBoundingClientRect(),
        options,
        point: position,
        viewport: {height: innerHeight, width: innerWidth},
      }
      follower.follow(
        createCursorTarget(surface),
        createCursorTarget({
          ...surface,
          reach: options?.eyeCursorReach ?? DEFAULT_TRACKING_OPTIONS.eyeCursorReach,
        }),
      )
    }
    const camera = (point: FacePosition) => {
      if (mode === 'camera-pose') {
        const pose = point.detected === false ? null : point.pose
        origin = {x: 0, y: 0}
        follower.follow(
          pose?.head ?? {x: 0, y: 0, z: 0},
          pose?.eyes ?? {x: 0, y: 0},
          point.body ?? {x: 0, y: 0},
        )
        return
      }
      const surface =
        reference ??
        canvasCameraSurface({
          bounds: canvas.getBoundingClientRect(),
          viewport: props.trackingInput?.viewport() ?? null,
        })
      if (surface === null) {
        origin = {x: 0, y: 0}
        follower.follow(point)
        return
      }
      const {origin: cameraOrigin, target: cameraTarget} = cameraTrackingPoints({
        options,
        point,
        surface,
      })
      origin = cameraOrigin
      follower.follow(cameraTarget)
    }

    const input = props.trackingInput
    followLocalCamera(props.localFace, mode, camera)
    const stop =
      input === undefined
        ? followBrowserPointer(mode, cursor)
        : input.connect({camera, cursor, mode, onError: props.onError})
    onCleanup(() => {
      stop?.()
      follower.dispose()
      release(parameterIds)
    })
  })
}
