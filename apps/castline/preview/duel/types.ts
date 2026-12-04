export const SIDES = ['wizard', 'opponent'] as const
export const PHASES = ['main', 'react', 'followUp'] as const
export const POSITIONS = ['center', 'front', 'right', 'back', 'left'] as const
export const ADJACENT = ['front', 'right', 'back', 'left'] as const
export const ELEMENTS = ['fire', 'water', 'earth', 'wind', 'dark', 'light'] as const

export type Side = (typeof SIDES)[number]
export type Phase = (typeof PHASES)[number]
export type Position = (typeof POSITIONS)[number]
export type Element = (typeof ELEMENTS)[number]
export type Mana = Record<Element | 'mana', number>
export type Size = 'small' | 'medium' | 'large' | 'huge'
export type Direction = 'overhead' | 'diagonal'
export type GroundStatus =
  | 'burning'
  | 'frozen'
  | 'water'
  | 'lava'
  | 'steam'
  | 'dark-smoke'
  | 'dark-liquid'
  | 'holy-water'

export interface Location {
  side: Side
  position: Position
}

export interface Ground {
  status: GroundStatus
  duration: number
}

export interface Trap {
  id: string
  from: number
  through: number
  element?: Element | 'mana'
}

export interface Fighter {
  id: Side
  hp: number
  mana: Mana
  guard: number
  quickGuard: number
  ward: number
  wardUsed: boolean
  cover: number
  coverUntil: number
  barrier: number
  barrierUntil: number
  burn: number
  burnFrom: number
  airborne: number
  harmony: boolean
  overflowUntil: number
  lastAction: string | null
  traps: Trap[]
}

export interface Summon extends Location {
  id: string
  spell: string
  owner: Side
  hp: number
  maxHp: number
  size: Size
  reward: number
  element: Element | 'mana'
  attack: number
  attacksAt: number | null
  delayed: boolean
  airborne: boolean
}

export interface Order {
  readonly id: string
  readonly args: readonly unknown[]
  readonly pierce?: boolean
  readonly parts?: readonly Order[]
}

export type Orders = Order | readonly Order[] | null

export interface Cast {
  uid: string
  id: string
  source: Side
  target: Location
  unit: string | null
  direction: Direction
  size: Size
  element: Element | 'mana'
  advanced: string | null
  paid: Mana
  damage: number
  precision: 'instant' | 'casting'
  projectile: boolean
  bolt: boolean
  reachable: boolean
  pierce: boolean
  airborneBonus?: number
  reference?: string
  sequence?: string
  trapCopy?: boolean
  trap?: string
}

export interface Duel {
  turn: number
  phase: Phase | 'ended'
  winner: Side | 'draw' | null
  fighters: Record<Side, Fighter>
  terrain: Record<Side, Partial<Record<Position, Ground>>>
  summons: Summon[]
  casting: Cast[]
  flying: Cast[]
  serial: number
}

export interface BattleEvent {
  kind:
    | 'cast'
    | 'launch'
    | 'impact'
    | 'modifier'
    | 'counter'
    | 'guard'
    | 'summon'
    | 'terrain'
    | 'mana'
    | 'trap'
    | 'result'
    | 'phase'
  text: string
  side?: Side
  spell?: string
  target?: Location
  cast?: Cast
  amount?: number
  privateTo?: Side
  motion?: 'channel' | 'release' | 'cancel'
}

export interface PhasePacket {
  before: Duel
  after: Duel
  events: readonly BattleEvent[]
}

export type PhaseResult =
  | {ok: true; duel: Duel; events: BattleEvent[]}
  | {ok: false; message: string}
