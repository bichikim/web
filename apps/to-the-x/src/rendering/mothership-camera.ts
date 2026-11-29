import {Camera3D, Matrix4} from '@pixi/3d'
import {
  MOTHERSHIP_GEOMETRY as hull,
  MOTHERSHIP_SECTION_FRAME,
  type MothershipView,
} from './mothership-design'

/* eslint-disable no-magic-numbers -- Lens, framing, and easing values are visual tuning. */
const HALF_FOV = (19 * Math.PI) / 180
const SLICE_MARGIN = 0.25

interface CameraRequest {
  readonly aspect: number
  readonly pitch: number
  readonly section: number
  readonly view: MothershipView
  readonly yaw: number
}

export interface MothershipCameraPose {
  readonly distance: number
  readonly halfWidth: number
  readonly perspective: number
  readonly pitch: number
  readonly slice: number
  readonly target: number
  readonly yaw: number
}

const mix = (from: number, to: number, progress: number) => from + (to - from) * progress
const ease = (progress: number) => {
  const unit = Math.min(1, Math.max(0, progress))
  return unit * unit * (3 - 2 * unit)
}

export const transitionMothershipCamera = (
  from: MothershipCameraPose,
  to: MothershipCameraPose,
  progress: number,
): MothershipCameraPose => {
  if (progress >= 1) {
    return to
  }
  const eased = ease(progress)
  const clipping = to.slice > from.slice ? ease((progress - 0.54) / 0.46) : ease(progress / 0.38)
  const turn = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw))
  return {
    distance: mix(from.distance, to.distance, eased),
    halfWidth: mix(from.halfWidth, to.halfWidth, eased),
    perspective: mix(from.perspective, to.perspective, eased),
    pitch: mix(from.pitch, to.pitch, eased),
    slice: mix(from.slice, to.slice, clipping),
    target: mix(from.target, to.target, eased),
    yaw: from.yaw + turn * eased,
  }
}

class MothershipCamera extends Camera3D {
  readonly perspectiveMatrix = new Matrix4()
  halfWidth = 1
  distance = 1
  perspectiveWeight = 1

  override computeProjection(aspect: number, out: Matrix4): Matrix4 {
    const {distance, far, halfWidth, near, perspectiveWeight} = this
    const halfHeight = halfWidth / aspect
    if (perspectiveWeight === 1) {
      return out.makePerspective(2 * Math.atan(halfHeight / distance), aspect, near, far)
    }
    out.makeOrthographic(-halfWidth, halfWidth, halfHeight, -halfHeight, near, far)
    if (perspectiveWeight > 0) {
      // Match both projections at the focal plane before blending their homogeneous coordinates.
      const lens = this.perspectiveMatrix.makePerspective(
        2 * Math.atan(halfHeight / distance),
        aspect,
        near,
        far,
      )
      out.elements.forEach((value, index) => {
        out.elements[index] = mix(value, lens.elements[index] / distance, perspectiveWeight)
      })
    }
    return out
  }
}

export const createMothershipCamera = (sections: number) => {
  const bow = (sections - 1) * hull.ringSpacing + hull.ringDepth
  const length = bow - hull.driveFace
  const origin = -(bow + hull.driveFace) / 2
  const extent = Math.hypot(length / 2, hull.radius.y)
  const depth = extent * 2 + hull.radius.y
  const camera = new MothershipCamera()
  const target = ({aspect, pitch, section, view, yaw}: CameraRequest): MothershipCameraPose => {
    switch (view) {
      case 'orbit': {
        const halfAngle = Math.atan(Math.tan(HALF_FOV) * Math.min(1, aspect))
        const distance = (extent * 1.06) / Math.sin(halfAngle)
        return {
          distance,
          halfWidth: distance * Math.tan(HALF_FOV) * aspect,
          perspective: 1,
          pitch,
          slice: 0,
          target: 0,
          yaw,
        }
      }
      case 'side':
        return {
          distance: depth,
          halfWidth: Math.max(length / 2, hull.radius.y * aspect) * 1.14,
          perspective: 0,
          pitch: 0,
          slice: 0,
          target: 0,
          yaw: 0,
        }
      case 'section': {
        const {radius, size} = MOTHERSHIP_SECTION_FRAME
        return {
          distance: depth,
          halfWidth: (hull.radius.y * size * Math.max(1, aspect)) / (2 * radius),
          perspective: 0,
          pitch: 0,
          slice: 1,
          target: origin + section * hull.ringSpacing,
          yaw: -Math.PI / 2,
        }
      }
    }
  }
  const apply = (pose: MothershipCameraPose) => {
    const {distance, halfWidth, perspective, pitch, slice, target, yaw} = pose
    const horizontal = distance * Math.cos(pitch)
    camera.mode = perspective === 0 ? 'orthographic' : 'perspective'
    camera.distance = distance
    camera.halfWidth = halfWidth
    camera.perspectiveWeight = perspective
    camera.near = Math.max(0.1, distance - mix(depth, SLICE_MARGIN, slice))
    camera.far = distance + mix(depth, hull.ringDepth + SLICE_MARGIN, slice)
    camera.position.set(
      target + horizontal * Math.sin(yaw),
      distance * Math.sin(pitch),
      horizontal * Math.cos(yaw),
    )
    camera.lookAt({x: target, y: 0, z: 0})
  }
  return {apply, camera, origin, target}
}
