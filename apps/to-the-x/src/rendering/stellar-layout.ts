import {stellarObjects} from '../game/stellar-objects'
import {
  stellarLayout as layoutStars,
  type StellarLayoutSource as StellarSource,
} from '../game/generation/stellar-layout'
import {SYSTEM_DISPLAY} from './system-display'
import type {GalaxySource} from '../game/types'
export interface StellarLayoutSource extends StellarSource, GalaxySource {
  readonly seed: number
}
/** Adds discovered names to the same geometry used by canonical planet coordinates. */
export const stellarLayout = (state: StellarLayoutSource, system: string) => {
  const objects = stellarObjects({...state, stars: state.stars ?? []}, system)
  return layoutStars(state, system, SYSTEM_DISPLAY).map((glyph) => ({
    ...glyph,
    body: objects.find((body) => body.id === glyph.body.id) ?? glyph.body,
  }))
}
