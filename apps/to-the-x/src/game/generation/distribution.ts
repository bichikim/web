import {GALAXY_FRAME} from './layout'
import type {GalaxySource} from '../types'
import {createRandom} from './random'
import {sampleSersic} from './sersic'
import {sampleFerrers} from './ferrers'
const TAU = Math.PI * 2
const CENTER = 0.5
const ASPECT = GALAXY_FRAME.height / GALAXY_FRAME.width
const LIMIT = 0.48
const EDGE_START = 0.36
const MINIMUM = 1e-12
const PROFILE_INDICES = {high: 4, low: 2, medium: 3} as const
const ELLIPTICAL_INDICES = [
  PROFILE_INDICES.low,
  PROFILE_INDICES.medium,
  PROFILE_INDICES.high,
] as const
const EDGE_COEFFICIENT = 3
const MODEL = {
  armContrast: 0.3,
  armContrastRange: 0.4,
  armCore: 0.04,
  armCount: 4,
  armWidth: 0.02,
  barExponent: 2.5,
  barFraction: 0.18,
  barLength: 0.15,
  barWidth: 0.04,
  bulgeFraction: 0.12,
  bulgeRadius: 0.035,
  clumpBase: 3,
  clumpFraction: 0.22,
  clumpRange: 0.18,
  clumpSize: 0.025,
  clumpSizeRange: 0.045,
  clumpSpread: 3,
  diskAxis: 0.85,
  diskAxisRange: 0.15,
  diskScale: 0.085,
  ellipticalAxis: 0.5,
  ellipticalAxisRange: 0.3,
  ellipticalRadius: 0.09,
  pitchBase: 0.28,
  pitchRange: 0.16,
  ripple: 0.09,
  rippleRate: 45,
} as const
interface Point {
  readonly x: number
  readonly y: number
}
const polar = (radius: number, angle: number): Point => ({
  x: radius * Math.cos(angle),
  y: radius * Math.sin(angle),
})
/** Projected observational profile families with game-selected scales and component weights. */
export const createDistribution = (world: GalaxySource): (() => Point) => {
  const random = createRandom(world.seed, `galaxy:3:${world.galaxy}`)
  const rotation = TAU * random()
  const direction = random() < CENTER ? -1 : 1
  const arms = world.galaxy === 'barred' || random() < CENTER ? 2 : MODEL.armCount
  const pitch = MODEL.pitchBase + random() * MODEL.pitchRange
  const contrast = MODEL.armContrast + random() * MODEL.armContrastRange
  const index = ELLIPTICAL_INDICES[Math.floor(random() * ELLIPTICAL_INDICES.length)]
  const axis =
    world.galaxy === 'elliptical'
      ? MODEL.ellipticalAxis + random() * MODEL.ellipticalAxisRange
      : MODEL.diskAxis + random() * MODEL.diskAxisRange
  const clumps = Array.from(
    {length: MODEL.clumpBase + Math.floor(random() * MODEL.clumpSpread)},
    () => {
      const center = polar(MODEL.clumpRange * Math.sqrt(random()), random() * TAU)
      return {...center, scale: MODEL.clumpSize + random() * MODEL.clumpSizeRange}
    },
  )
  const radius = () => -Math.log(Math.max(MINIMUM, random() * random())) * MODEL.diskScale
  const disk = () => polar(radius(), TAU * random())
  const armWeight = (distance: number, angle: number) => {
    const start = world.galaxy === 'barred' ? MODEL.barLength : MODEL.armCore
    const turn = (direction * Math.log(Math.max(distance, start) / start)) / Math.tan(pitch)
    const phase = turn + Math.sin(distance * MODEL.rippleRate) * MODEL.ripple
    const period = TAU / arms
    const delta = ((((angle - phase + period / 2) % period) + period) % period) - period / 2
    const ridge = Math.exp(-CENTER * ((distance * delta) / MODEL.armWidth) ** 2)
    const ramp =
      world.galaxy === 'barred'
        ? Math.max(0, Math.min(1, (distance - start) / MODEL.armCore))
        : distance / (distance + start)
    return (1 + contrast * ramp * ridge) / (1 + contrast)
  }
  const spiral = () => {
    const component = random()
    if (component < MODEL.bulgeFraction) {
      return polar(sampleSersic(random, 2, MODEL.bulgeRadius), random() * TAU)
    }
    if (world.galaxy === 'barred' && component < MODEL.bulgeFraction + MODEL.barFraction) {
      return sampleFerrers(random, MODEL.barLength, MODEL.barWidth, MODEL.barExponent)
    }
    const distance = radius()
    let angle = random() * TAU
    while (random() > armWeight(distance, angle)) {
      angle = random() * TAU
    }
    return polar(distance, angle)
  }
  const irregular = () => {
    if (random() > MODEL.clumpFraction) {
      return disk()
    }
    const clump = clumps[Math.floor(random() * clumps.length)]
    const offset = polar(sampleSersic(random, 1, clump.scale), random() * TAU)
    return {x: clump.x + offset.x, y: clump.y + offset.y}
  }
  const sample = (): Point => {
    switch (world.galaxy) {
      case 'spiral':
      case 'barred':
        return spiral()
      case 'elliptical':
        return polar(sampleSersic(random, index, MODEL.ellipticalRadius), random() * TAU)
      case 'irregular':
        return irregular()
      case 'legacy':
        throw new Error('구형 성도는 기존 좌표 생성기를 사용해야 합니다.')
    }
  }
  const accepted = (point: Point) => {
    const distance = Math.hypot(point.x, point.y)
    if (distance <= EDGE_START) {
      return true
    }
    if (distance >= LIMIT) {
      return false
    }
    const fade = (LIMIT - distance) / (LIMIT - EDGE_START)
    return random() < fade * fade * (EDGE_COEFFICIENT - 2 * fade)
  }
  return () => {
    let point = sample()
    while (!accepted(point)) {
      point = sample()
    }
    const y = point.y * axis
    return {
      x: CENTER + (point.x * Math.cos(rotation) - y * Math.sin(rotation)) * ASPECT,
      y: CENTER + point.x * Math.sin(rotation) + y * Math.cos(rotation),
    }
  }
}
