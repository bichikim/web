import data from '../../docs/magic.json' with {type: 'json'}
import type {Element, GroundStatus, Phase, Position, Size} from './types'

export interface SpellStats {
  readonly manaCost: number
  readonly castType?: 'instant' | 'casting'
  readonly baseDamage?: number
  readonly groundEffectBonusTurns?: number
  readonly baseManaReward?: number
  readonly summonSize?: Size
}

interface Effect {
  readonly hp?: number | string
  readonly status?: GroundStatus
  readonly duration?: number
}

interface EffectGroup {
  readonly target: string
  readonly effects: readonly Effect[]
}

export interface Spell {
  readonly id: string
  readonly kind: string
  readonly element: Element | 'mana'
  readonly advancedElement?: string
  readonly phases: readonly Phase[] | null
  readonly castType: string | null
  readonly targets: readonly string[]
  readonly manaCost: number | string
  readonly manaCostByElement?: Partial<Record<Element, number>>
  readonly delivery?: string
  readonly ignoresSmoke?: boolean
  readonly projectileType?: string
  readonly impactPositions?: readonly Position[]
  readonly sizes?: readonly Size[]
  readonly stats?: Partial<Record<Size, SpellStats>>
  readonly summonSize?: string
  readonly hp?: number
  readonly attackPower?: number
  readonly onHitEffects?: Readonly<Record<string, readonly EffectGroup[]>>
  readonly onCastEffects?: Readonly<Record<string, readonly EffectGroup[]>>
}

export const baseHitHp = (spell: Spell): number | string =>
  spell.onHitEffects?.any?.[0]?.effects[0]?.hp ?? 0

export const MAX_HP = 18
export const MAX_MANA = 8
export const LAST_TURN = 12
export const SCRIPT_LIMIT = 400
export const BASE_SCRIPT_LIMIT = 1200
export const MAX_SEQUENCE = 7

const core = {
  arm: {element: 'mana', manaCost: data.trapRules.defaults.manaCost, phases: ['main', 'followUp']},
  'frost-field': {
    castType: 'casting',
    element: 'water',
    manaCost: 2,
    phases: ['main'],
    targets: ['self', 'enemy'],
  },
  guard: {element: 'earth', manaCost: 2, phases: ['main']},
  hex: {element: 'dark', manaCost: 2, phases: ['main'], targets: ['enemy']},
  'ice-cover': {element: 'water', manaCost: 1, phases: ['followUp']},
  'prepare-barrier': {element: 'earth', manaCost: 4, phases: ['followUp']},
  'quick-guard': {element: 'earth', manaCost: 2, phases: ['react']},
  'summon-dragon': {element: 'fire', manaCost: 5, phases: ['main'], targets: ['self']},
  ward: {element: 'earth', manaCost: 3, phases: ['main']},
} satisfies Record<string, Partial<Spell>>

const support: Spell[] = Object.entries(core).map(([id, config]) => ({
  castType: 'instant',
  id,
  kind: 'support',
  targets: ['self'],
  ...config,
}))

export const SPELLS = [...(data.spells as Spell[]), ...support]
export const BOLT_RECIPES: Readonly<Record<string, string>> = {
  earth: 'stone-bont',
  fire: 'fire-bolt',
  ice: 'ice-bolt',
  water: 'water-ball',
}

export const supportsPiercing = (id: string): boolean => Object.values(BOLT_RECIPES).includes(id)

export const TRAP_LIMIT = data.trapRules.maxInstalledPerCaster
export const TRAP_TURNS = data.trapRules.defaults.activeTurns

export const SPELL_NAMES: Readonly<Record<string, string>> = {
  arm: '함정 설치',
  'chain-lightning': '연쇄 번개',
  consume: '컨슘',
  'dark-mana-spirit': '어둠 마나 스피릿',
  'dark-veil': '어둠의 장막',
  'earth-mana-spirit': '땅 마나 스피릿',
  earthquake: '지진',
  'fire-bolt': '불 볼트',
  'fire-mana-spirit': '불 마나 스피릿',
  'frost-field': '서리 장판',
  guard: '돌 보호막',
  hex: '화상 저주',
  'ice-bolt': '아이스 볼트',
  'ice-cover': '얼음 엄폐물',
  'light-mana-spirit': '빛 마나 스피릿',
  'mana-spirit': '마나 스피릿',
  meteor: '메테오',
  'prepare-barrier': '후속 결계',
  'quick-guard': '찰나 막기',
  'stone-bont': '스톤 본트',
  'summon-boulder': '바위 소환',
  'summon-dragon': '드래곤 소환',
  thunderstorm: '번개 폭풍',
  'volcanic-eruption': '화산 폭발',
  ward: '지속 보호막',
  'water-ball': '워터볼',
  'water-mana-spirit': '물 마나 스피릿',
  'wind-cut': '윈드 컷',
  'wind-interrupt': '시전 방해',
  'wind-mana-spirit': '바람 마나 스피릿',
  'wind-redirect': '궤도 틀기',
}

export const TRAPS = {
  666: {element: 'dark', name: '666'},
  'bolt-split': {element: 'wind', name: '볼트 가르기'},
  'elemental-harmony': {element: 'light', name: '원소 조화'},
  'enemy-projectile': {element: 'earth', name: '투사체 감지'},
  'exploit-weak': {element: 'dark', name: '약자 착취'},
  'overflowing-mana': {element: 'mana', name: '넘치는 마나'},
  'own-main-canceled': {element: 'mana', name: '시전 환급'},
  'sevenfold-volley': {element: 'fire', name: '칠성 연사'},
  'weakened-ground': {element: 'earth', name: '약해진 지면'},
  'wind-surf': {element: 'wind', name: '윈드 서프'},
} as const

export const POS_NAMES: Record<Position, string> = {
  back: '뒤',
  center: '가운데',
  front: '앞',
  left: '왼쪽',
  right: '오른쪽',
}

export const ELEMENT_NAMES: Record<keyof import('./types').Mana, string> = {
  dark: '어둠',
  earth: '땅',
  fire: '불',
  light: '빛',
  mana: '무속성',
  water: '물',
  wind: '바람',
}

export const GROUND_NAMES: Record<GroundStatus, string> = {
  burning: '화염',
  'dark-liquid': '어둠 액체',
  'dark-smoke': '어둠 연막',
  frozen: '결빙',
  'holy-water': '성수',
  lava: '용암',
  steam: '수증기',
  water: '물',
}

export const PHASE_NAMES: Record<Phase | 'ended', string> = {
  ended: '결투 종료',
  followUp: '후속 시전',
  main: '메인 시전',
  react: '찰나 시전',
}
