import {BALANCE} from './balance'
import {randomNumber, record} from './state'
import type {GameDraft, ModuleId} from './types'
export const damageShip = (state: GameDraft, damage: number, unpowered = false) => {
  const shield = unpowered ? 0 : state.shields
  const impact = Math.max(0, damage - shield)
  const absorbed = Math.min(impact, state.armor * BALANCE.armorAbsorption)
  state.armor = Math.max(0, state.armor - impact)
  state.hull = Math.max(0, state.hull - (impact - absorbed))
  if (impact > absorbed + BALANCE.shieldCapacity) {
    const installed = (Object.keys(state.modules) as ModuleId[]).filter(
      (id) => state.modules[id] > 0,
    )
    const damaged = installed[Math.floor(randomNumber(state) * installed.length)]
    if (damaged !== undefined && !state.damaged.includes(damaged)) {
      state.damaged.push(damaged)
    }
  }
  record(
    state,
    `충격 발생. 장갑 ${Math.round(state.armor)} · 선체 ${Math.round(state.hull)}.`,
    'warning',
  )
}
