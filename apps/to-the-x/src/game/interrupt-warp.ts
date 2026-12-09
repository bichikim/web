import {BALANCE} from './balance'
import {damageShip} from './damage'
import {randomNumber} from './state'
import type {GameDraft} from './types'

/** Leaving an active warp uses the same energy loss and damage rules for any cause. */
export const interruptWarp = (state: GameDraft): void => {
  const {location} = state
  if (location.kind !== 'warp') {
    return
  }
  state.energy = 0
  const fallback = state.planets.find((planet) => planet.system === location.from)
  state.location = {
    kind: 'orbit',
    planet: fallback?.id ?? `star:${location.from}`,
    system: location.from,
  }
  if (randomNumber(state) < BALANCE.warpDropDamageChance) {
    damageShip(state, BALANCE.warpDropDamage, true)
  }
}
