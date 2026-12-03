import {createCraft} from './crafts'
import {mothershipId} from './mothership-fleet'
import type {Craft, GameDraft} from './types'

type DraftShip = GameDraft | NonNullable<GameDraft['fleet']>[number]

export const completeCraft = (ship: DraftShip, role: Craft['role'], turn: number): void => {
  const prefix = mothershipId(ship) === 'mothership' ? '' : `${mothershipId(ship)}:`
  const name = role === 'scout' ? '탐사선' : '채집선'
  const existing = new Set(ship.crafts.map((craft) => craft.id))
  const base = `${prefix}${role}-${turn}`
  let sequence = 1
  while (existing.has(sequence === 1 ? base : `${base}-${sequence}`)) {
    sequence += 1
  }
  const suffix = sequence === 1 ? '' : `-${sequence}`
  ship.crafts.push(createCraft(`${base}${suffix}`, `${name} ${turn}${suffix}`, role))
}
