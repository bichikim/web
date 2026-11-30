import {
  ADJACENT,
  type Cast,
  type Duel,
  ELEMENTS,
  type Fighter,
  type Location,
  type Mana,
  type Position,
  type Side,
  type Trap,
} from './types'

export const otherSide = (side: Side): Side => (side === 'wizard' ? 'opponent' : 'wizard')
export const sideName = (side: Side): string => (side === 'wizard' ? '청록' : '주황')
export const emptyMana = (): Mana => ({
  dark: 0,
  earth: 0,
  fire: 0,
  light: 0,
  mana: 0,
  water: 0,
  wind: 0,
})
export const nearby = (position: Position): readonly Position[] =>
  position === 'center' ? ADJACENT : ['center']
export const sameLocation = (first: Location, second: Location): boolean =>
  first.side === second.side && first.position === second.position
export const canBlockProjectile = (cast: Pick<Cast, 'reachable' | 'target' | 'unit'>): boolean =>
  cast.reachable && cast.target.position === 'center' && cast.unit === cast.target.side

export function occupants(duel: Duel, location: Location): string[] {
  const summons = duel.summons.filter((unit) => unit.hp > 0 && sameLocation(unit, location))
  return [
    ...(location.position === 'center' ? [location.side] : []),
    ...summons.map((unit) => unit.id),
  ]
}

export function spendTrap(fighter: Fighter, match: string | Trap, turn: number): boolean {
  const index = fighter.traps.findIndex(
    (trap) =>
      (typeof match === 'string' ? trap.id === match : trap === match) &&
      trap.from <= turn &&
      trap.through >= turn,
  )
  if (index < 0) {
    return false
  }
  fighter.traps.splice(index, 1)
  return true
}

export function describeMana(mana: Mana, labels: Readonly<Record<keyof Mana, string>>): string {
  return (['mana', ...ELEMENTS] as const)
    .filter((key) => mana[key] > 0)
    .map((key) => `${labels[key]} ${mana[key]}`)
    .join(' · ')
}
