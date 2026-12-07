import type {Place, Task, Trigger} from './types'
export const PLANET_TYPES = {
  'gas-giant': {id: 'gas-giant', name: '가스 거성'},
  icy: {id: 'icy', name: '얼음형 행성'},
  rocky: {id: 'rocky', name: '암석형 행성'},
} as const
export const PLACES: readonly Place[] = [
  {
    ...PLANET_TYPES.rocky,
    tasks: ['research', 'analysis', 'repair', 'rescue', 'transport', 'negotiation', 'containment'],
  },
  {
    ...PLANET_TYPES.icy,
    tasks: ['research', 'analysis', 'repair', 'rescue', 'transport', 'negotiation', 'containment'],
  },
  {
    ...PLANET_TYPES['gas-giant'],
    tasks: ['research', 'analysis', 'containment'],
  },
  {
    id: 'asteroids',
    name: '소행성대',
    tasks: ['research', 'analysis', 'repair', 'rescue', 'transport', 'negotiation', 'containment'],
  },
  {
    id: 'orbit',
    name: '행성 궤도',
    tasks: ['research', 'analysis', 'repair', 'rescue', 'transport', 'negotiation', 'containment'],
  },
  {
    id: 'mothership',
    name: '모함 내부',
    tasks: ['research', 'analysis', 'repair', 'rescue', 'transport', 'containment'],
  },
]
export const TRIGGERS: readonly Trigger[] = [
  {
    id: 'exploration',
    name: '탐사',
    places: ['rocky', 'icy', 'gas-giant', 'asteroids', 'orbit'],
    tasks: ['research', 'analysis', 'repair', 'rescue', 'transport', 'negotiation', 'containment'],
  },
  {
    id: 'operation',
    name: '시설 운영',
    places: ['rocky', 'icy', 'asteroids', 'orbit', 'mothership'],
    tasks: ['research', 'analysis', 'repair', 'rescue', 'transport', 'containment'],
  },
]
export const TASKS: readonly Task[] = [
  {
    completion: {kind: 'knowledge'},
    id: 'research',
    name: '연구',
    requirements: ['연구 시설', '연구원'],
    unit: '연구력',
  },
  {
    completion: {kind: 'knowledge'},
    id: 'analysis',
    name: '분석',
    requirements: ['관측 자료·표본·기록'],
    unit: '작업량',
  },
  {
    completion: {
      condition: '수리 대상의 작동 기능이 복구됨. 기능 복구와 재가동 여부를 구분함.',
      kind: 'execution',
    },
    id: 'repair',
    name: '제작·수리',
    requirements: ['소모품', '작업자'],
    unit: '작업량',
  },
  {
    completion: {
      condition: '도움이 필요한 대상의 구조·보호가 완료됨. 플레이어 인구 합류는 별도 효과임.',
      kind: 'execution',
    },
    id: 'rescue',
    name: '구조·의료',
    requirements: ['수용 공간', '승무원'],
    unit: '인원',
  },
  {
    completion: {
      condition:
        '문제 해결에 필요한 운송 대상을 목적지에 실제로 옮김. 기록 분석이나 운송 계획 수립으로 대신하지 않음.',
      kind: 'execution',
    },
    id: 'transport',
    name: '운송',
    requirements: ['함선', '자원'],
    unit: '전달 수량',
  },
  {
    completion: {kind: 'knowledge'},
    id: 'negotiation',
    name: '협상',
    requirements: ['접근 허용', '약속 이행'],
    unit: '작업량',
  },
  {
    completion: {
      condition:
        '발생원과 퍼진 위험 전체가 선택한 경계 안에 격리됨. 위험 자체의 제거를 뜻하지 않음.',
      kind: 'execution',
    },
    id: 'containment',
    name: '봉쇄',
    requirements: ['함선'],
    unit: '작업량',
  },
]
export {PRESETS} from './presets'
