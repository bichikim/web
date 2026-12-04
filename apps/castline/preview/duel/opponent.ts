/* eslint-disable no-magic-numbers -- These thresholds are the authored practice opponent strategy. */
import {otherSide} from './board'
import {prepare} from './prepare'
import {type Duel, type Order} from './types'

const order = (id: string, ...args: unknown[]): Order => ({args, id})

function addMainOrders(duel: Duel, ideas: Order[]): void {
  const self = duel.fighters.opponent
  const player = duel.fighters[otherSide('opponent')]
  if (player.hp <= 3) {
    ideas.push(order('fire-bolt', 'enemy'))
  }
  if (duel.turn % 4 === 0) {
    ideas.push(order('meteor', 'enemy', 'center', 'overhead', 'large'))
  } else if (duel.turn % 4 === 3) {
    ideas.push(order('summon-dragon', 'self'))
  } else if (duel.turn % 4 === 2) {
    ideas.push(order('water-ball', 'enemy'))
  }
  if (self.hp <= 5 && player.lastAction === 'projectile' && duel.turn % 2 === 0) {
    ideas.push(order('guard'))
  }
  ideas.push(order('fire-bolt', 'enemy'))
}

export function chooseOpponent(duel: Duel): Order | null {
  const self = duel.fighters.opponent
  const ideas: Order[] = []
  switch (duel.phase) {
    case 'main':
      addMainOrders(duel, ideas)
      break
    case 'react':
      if (duel.casting.some(({source}) => source === 'wizard')) {
        ideas.push(order('wind-interrupt', 'enemy'))
      }
      if (duel.flying.some(({target, reachable}) => target.side === 'opponent' && reachable)) {
        ideas.push(order('quick-guard'))
      }
      break
    case 'followUp':
      if (duel.terrain.opponent.center?.status === 'frozen') {
        ideas.push(order('ice-cover'))
      }
      if (self.mana.mana >= 4 && self.hp < 9 && self.barrier === 0) {
        ideas.push(order('prepare-barrier'))
      }
      if (self.mana.mana >= 3 && self.traps.length === 0 && duel.turn % 3 === 0) {
        ideas.push(order('arm', 'enemy-projectile'))
      }
      break
    case 'ended':
      return null
  }
  return ideas.find((idea) => prepare(duel, 'opponent', idea).ok) ?? null
}
