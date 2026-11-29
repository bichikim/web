import {SETTINGS} from './settings/current'
import {BALANCE} from './balance'
import type {
  Cause,
  FacilityChange,
  FacilityId,
  ModuleId,
  Profession,
  ResearchId,
  ResourceId,
  Resources,
  SourceResources,
} from './types'
import {type ConversionId, RESOURCES} from './core/resources'
export const EMPTY_SOURCES: SourceResources = {'energy-source': 0, food: 0, metal: 0, rare: 0}
export const EMPTY_RESOURCES: Resources = {...EMPTY_SOURCES, alloy: 0, consumables: 0}
export const PROFESSION_NAMES: Readonly<Record<Profession, string>> = {
  crew: '승무원',
  researcher: '연구원',
  worker: '작업자',
}
export const RESOURCE_NAMES: Readonly<Record<ResourceId, string>> = {
  alloy: RESOURCES.alloy.name,
  consumables: RESOURCES.consumables.name,
  'energy-source': RESOURCES['energy-source'].name,
  food: '식량',
  metal: '금속',
  rare: '희귀 재료',
}
/** Names of planetary source deposits, distinct from usable inventory. */
export const DEPOSIT_NAMES: Readonly<Record<keyof SourceResources, string>> = {
  'energy-source': '에너지원',
  food: '식량원',
  metal: '금속 광물',
  rare: RESOURCE_NAMES.rare,
}
export const CAUSES: Readonly<
  Record<
    Cause,
    {
      readonly name: string
      readonly description: string
      readonly deadline: number
      readonly initialFood: number
      readonly armor: number
      readonly hull: number
    }
  >
> = SETTINGS.causes
export const MODULES: Readonly<
  Record<
    ModuleId,
    {
      readonly name: string
      readonly cost: Partial<Resources>
      readonly personnel?: number
      readonly space: number
      readonly upkeep: number
      readonly work: number
      readonly description: string
    }
  >
> = SETTINGS.modules
export const FACILITY_CHANGE_NAMES: Readonly<Record<FacilityChange, string>> = {
  demolish: '철거',
  disable: '가동 정지',
  enable: '가동 재개',
  upgrade: '개선',
}
export interface FacilityDefinition {
  readonly levels: readonly number[]
  readonly recipe?: ConversionId
  readonly name: string
  readonly cost: Partial<Resources>
  readonly space: number
  readonly upkeep: number
  readonly personnel: number
  readonly profession: Profession
  readonly effects: {
    readonly research?: number
    readonly food?: number
    readonly generation?: number
    readonly range?: number
  }
}
export const FACILITIES: Readonly<Record<FacilityId, FacilityDefinition>> = SETTINGS.facilities
export const RESEARCH: Readonly<
  Record<
    ResearchId,
    {
      readonly name: string
      readonly required: number
      readonly description: string
    }
  >
> = SETTINGS.research
export const FAILURE_MESSAGES = {
  busy: '이미 진행 중인 작업이 있습니다.',
  capacity: '수용 공간 또는 적재 공간이 부족합니다.',
  completed: '이미 완료되었거나 여정이 끝났습니다.',
  'craft-away': '동행 함선이 모두 격납되어야 합니다. 귀환시키거나 남기기로 결정하세요.',
  'no-energy': '이번 턴에 배분할 에너지가 부족합니다.',
  'no-mothership': '모함 건조를 먼저 완료해야 합니다.',
  'no-route': '아직 확보되지 않은 경로입니다. 강행 워프를 선택할 수 있습니다.',
  'no-stock': '필요한 자원이 부족합니다.',
  'not-surveyed': '탐사선으로 현지 환경을 먼저 조사해야 합니다.',
  'out-of-range': '항성계가 분석 가능 거리 밖에 있습니다.',
  population: '기반을 유지할 인원이 부족합니다.',
  unavailable: '현재 위치·상태에서는 실행할 수 없습니다.',
  'warp-out-of-range': '최대 워프 거리를 초과합니다.',
} as const
export const MIN_POPULATION = 1

export const CRAFT_STATUS_NAMES = {
  abandoned: '남겨짐',
  docked: '격납',
  outbound: '출항 중',
  returning: '귀환 중',
  working: '임무 수행',
} as const
