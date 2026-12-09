import type {EventPlayerContext} from './player-context'

export type NarrativeBand = 'low' | 'balanced' | 'high'
type CurrentField = 'energy' | 'food' | 'personnel' | 'facility'
export interface NarrativeCondition {
  readonly field: CurrentField
  readonly owner: 'player'
  readonly location: 'mothership'
  readonly score: number
  readonly band: NarrativeBand
  readonly observation: string
}
export interface NarrativeContext {
  readonly participants: {
    readonly player: {readonly id: 'player'; readonly role: 'acting-side'; readonly name: string}
    readonly encounter: {
      readonly id: 'encounter'
      readonly role: 'encountered-side'
      readonly name: string
    } | null
  }
  readonly eventLocation: string
  readonly conditions: readonly NarrativeCondition[]
  readonly stateFocus: readonly NarrativeCondition[]
  readonly requirements: readonly {readonly name: string; readonly fulfillment: 'unassessed'}[]
  readonly actionFeasibility: 'unassessed'
}
export interface NarrativeContextInput {
  readonly player: EventPlayerContext
  readonly actor: string | null
  readonly location: string
  readonly requirements: readonly string[]
}
const LOW_STATE = 2
const HIGH_SCORE = 7
const MAXIMUM_CONDITIONS = 3
const CONDITIONS = [
  {
    balanced: '플레이어 측 작업 인력의 가용 수준은 중간 범위다.',
    field: 'personnel',
    high: '플레이어 측 작업 인력의 가용 수준이 높다.',
    low: '플레이어 측에서 이번 작업에 배치할 인력의 가용 수준이 낮다.',
  },
  {
    balanced: '플레이어 측 모함의 작업 설비 상태는 중간 범위다.',
    field: 'facility',
    high: '플레이어 측 모함의 작업 설비 상태가 양호하다.',
    low: '플레이어 측 모함의 작업 설비 상태가 낮다. 목적지 행성의 설비 상태가 아니다.',
  },
  {
    balanced: '플레이어 측 모함의 예비 에너지 보유 수준은 중간 범위다.',
    field: 'energy',
    high: '플레이어 측 모함의 예비 에너지 보유 수준이 높다.',
    low: '플레이어 측 모함의 예비 에너지 보유 수준이 낮다.',
  },
  {
    balanced: '플레이어 측 모함의 식량 보유 수준은 중간 범위다.',
    field: 'food',
    high: '플레이어 측 모함의 식량 보유 수준이 높다.',
    low: '플레이어 측 모함의 식량 보유 수준이 낮다.',
  },
] as const
const band = (score: number, low: number): NarrativeBand =>
  score <= low ? 'low' : score >= HIGH_SCORE ? 'high' : 'balanced'
export const createNarrativeContext = (input: NarrativeContextInput): NarrativeContext => {
  const conditions: NarrativeCondition[] = CONDITIONS.map((definition) => {
    const score = input.player.current[definition.field]
    const level = band(score, LOW_STATE)
    return {
      band: level,
      field: definition.field,
      location: 'mothership',
      observation: definition[level],
      owner: 'player',
      score,
    }
  })
  const low = conditions.filter((condition) => condition.band === 'low')
  const focused = low.length > 0 ? low : conditions.filter((condition) => condition.band === 'high')
  return {
    actionFeasibility: 'unassessed',
    conditions,
    eventLocation: input.location,
    participants: {
      encounter:
        input.actor === null
          ? null
          : {id: 'encounter', name: input.actor, role: 'encountered-side'},
      player: {id: 'player', name: '플레이어 측 승무원', role: 'acting-side'},
    },
    requirements: input.requirements.map((name) => ({fulfillment: 'unassessed', name})),
    stateFocus: focused.slice(0, MAXIMUM_CONDITIONS),
  }
}
