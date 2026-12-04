/* eslint-disable no-magic-numbers -- Camera compositions and their cue timings are authored here. */
import * as THREE from 'three'
import {clamp} from '../primitives.mjs'

export const RELEASE_AT = 0.47
export const IMPACT_AT = 0.73

const smooth = (value) => {
  const t = clamp(value)
  return t * t * (3 - 2 * t)
}

export const clipFor = (cast) =>
  cast.precision === 'instant' ? 'instant' : cast.id === 'meteor' ? 'meteor' : 'casting'

export function describeShot(packet) {
  const casts = new Set(
    packet.events
      .filter((event) => (event.kind === 'launch' || event.motion) && event.cast)
      .map((event) => event.cast.source),
  )
  const hits = new Set(
    packet.events
      .filter((event) => event.kind === 'impact' && event.target)
      .map((event) => event.target.side),
  )
  return {casts, hits}
}

export function createDirector() {
  const camera = new THREE.PerspectiveCamera()
  return (base, pivot, shot, {enabled, ratio, side}) => {
    if (!enabled || !shot || ratio <= 0 || ratio >= 1) {
      return base
    }
    const ownCast = shot.casts.has(side)
    if (!ownCast && !shot.hits.has(side)) {
      return base
    }
    const strength = smooth(ratio / 0.21) * smooth((1 - ratio) / 0.18)
    camera.copy(base)
    camera.position.lerp(pivot, strength * (ownCast ? 0.085 : 0.045))
    return camera
  }
}
