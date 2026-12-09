import type {EffectTarget, StructureKind} from './types'

export const STRUCTURE_KINDS = [
  {id: 'rescue', name: '구조', preset: 'rescue', task: 'rescue'},
  {id: 'breakdown', name: '설비 고장', preset: 'machine', task: 'repair'},
  {id: 'signal', name: '미확인 신호', preset: 'signal', task: 'analysis'},
] as const

export const EFFECT_NAMES: Readonly<Record<EffectTarget, string>> = {
  consumables: '소모품',
  crewExperience: '승무원 경험치',
  energy: '에너지',
  metal: '금속',
  population: '인구',
  research: '연구',
  shuttle: '수송선',
}

export const STRUCTURE_FIELDS = [
  {key: 'situation', name: '상황'},
  {key: 'constraint', name: '제약'},
] as const
