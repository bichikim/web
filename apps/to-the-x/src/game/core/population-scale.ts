import {PROFESSIONS, type ResourceNode} from './resources'

export interface PopulationScale {
  readonly appliesTo: readonly ResourceNode[]
  readonly individualsPerUnit: number | null
  readonly kind: 'large-group'
  readonly meaning: string
  readonly scope: string
}

export const POPULATION_SCALE: PopulationScale = {
  appliesTo: ['population', ...PROFESSIONS],
  individualsPerUnit: null,
  kind: 'large-group',
  meaning:
    '인구 1단위는 개인 한 명이 아닌 대규모 주민 집단을 나타냄. 정확한 인원 환산값은 아직 정하지 않음.',
  scope:
    '거주 구역·생활 공동체 규모의 인구 이동과 보호·상실. 대상이 함께 생활하는 공간과 집단 전체의 이동·보호 과정으로 규모가 드러남. 직군도 같은 집단 단위를 사용함.',
}
