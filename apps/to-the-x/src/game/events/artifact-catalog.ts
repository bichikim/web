import type {EventTask} from './player-context'

export type EventTrigger = 'exploration' | 'operation'
export type EventPlace = 'rocky' | 'icy' | 'gas-giant' | 'asteroids' | 'orbit' | 'mothership'
export type ArtifactTarget =
  | 'physical'
  | 'people'
  | 'terrain'
  | 'subsurface'
  | 'communication'
  | 'text'
  | 'ancient-text'
  | 'contamination'
  | 'biosignals'
  | 'specimen'
  | 'observations'
  | 'records'
const SOLID_PLACES = ['rocky', 'icy', 'asteroids'] as const
const EXPLORATION_PLACES = ['rocky', 'icy', 'gas-giant', 'asteroids', 'orbit'] as const
const OPERATION_PLACES = ['rocky', 'icy', 'asteroids', 'orbit', 'mothership'] as const
const FIELD_PLACES = ['rocky', 'icy', 'asteroids', 'orbit'] as const
export interface ArtifactUse {
  readonly effects: readonly string[]
  readonly tasks: readonly EventTask[]
  readonly places: readonly EventPlace[]
}
const DEFINITIONS = [
  {
    id: 'scout-drone',
    name: '소형 정찰 드론',
    targets: ['terrain'],
    uses: {
      exploration: {
        effects: [
          '좁은 통로와 접근하기 어려운 지형을 소형 드론으로 정찰하고 영상·관측 자료 확보를 보조함.',
        ],
        places: SOLID_PLACES,
        tasks: ['research', 'analysis', 'repair', 'rescue', 'transport', 'containment'],
      },
    },
  },
  {
    id: 'strata-scanner',
    name: '지층 스캐너',
    targets: ['subsurface'],
    uses: {
      exploration: {
        effects: [
          '지하 공동·매몰 구조물·지층의 불안정한 구간을 관측해 탐사 경로와 조사 지점 판단을 보조함.',
        ],
        places: SOLID_PLACES,
        tasks: ['research', 'analysis', 'rescue', 'containment'],
      },
    },
  },
  {
    id: 'language-translator',
    name: '자동언어 번역기',
    targets: ['communication', 'text'],
    uses: {
      exploration: {
        effects: [
          '대응할 수 있는 언어의 발화·문자·표지를 번역해 현장 의사소통과 기록 해석을 보조함.',
        ],
        places: EXPLORATION_PLACES,
        tasks: ['research', 'analysis', 'repair', 'rescue', 'negotiation'],
      },
      operation: {
        effects: [
          '시설의 안내문·조작 지침·작업자 간 언어를 번역해 운영 절차 이해와 의사소통을 보조함.',
        ],
        places: OPERATION_PLACES,
        tasks: ['research', 'analysis', 'repair', 'rescue', 'containment'],
      },
    },
  },
  {
    id: 'ancient-language-translator',
    name: '고대 언어 번역기',
    targets: ['ancient-text'],
    uses: {
      exploration: {
        effects: [
          '고대 문자·비문·유물 기록을 기존 해석 자료와 대조해 의미와 해석 후보를 찾는 일을 보조함.',
        ],
        places: EXPLORATION_PLACES,
        tasks: ['research', 'analysis', 'repair', 'containment'],
      },
      operation: {
        effects: [
          '시설에 남은 고대 조작 문구와 정비 기록을 해석해 장치의 목적과 절차를 이해하도록 보조함.',
        ],
        places: OPERATION_PLACES,
        tasks: ['research', 'analysis', 'repair', 'containment'],
      },
    },
  },
  {
    id: 'environment-isolation',
    name: '환경 격리 장비',
    targets: ['contamination'],
    uses: {
      exploration: {
        effects: [
          '탐사 중 유해 물질과 오염원에 직접 노출되는 것을 줄여 현장 조사와 작업을 보조함.',
        ],
        places: EXPLORATION_PLACES,
        tasks: ['research', 'analysis', 'repair', 'rescue', 'transport', 'containment'],
      },
      operation: {
        effects: ['시설의 오염·누출 구역에서 작업자와 취급 대상을 격리해 점검·수리·처치를 보조함.'],
        places: OPERATION_PLACES,
        tasks: ['research', 'analysis', 'repair', 'rescue', 'transport', 'containment'],
      },
    },
  },
  {
    id: 'biosignal-detector',
    name: '생명 신호 탐지기',
    targets: ['biosignals'],
    uses: {
      exploration: {
        effects: [
          '잔해·동굴·미확인 구역의 생체 신호를 관측해 생명 흔적 조사와 구조 대상 탐색을 보조함.',
        ],
        places: EXPLORATION_PLACES,
        tasks: ['research', 'analysis', 'rescue', 'containment'],
      },
      operation: {
        effects: [
          '시설 내부의 생체 신호와 분포 변화를 관측해 인원 탐색과 격리 구역 점검을 보조함.',
        ],
        places: OPERATION_PLACES,
        tasks: ['research', 'analysis', 'rescue', 'containment'],
      },
    },
  },
  {
    id: 'ai-support-robot',
    name: 'AI 보조 로봇',
    targets: ['physical', 'people', 'terrain'],
    uses: {
      exploration: {
        effects: [
          '탐사 현장의 물리 작업을 보조함.',
          '주변 변화와 위험 징후를 살피고 탐사 중 상황 판단을 보조함.',
        ],
        places: FIELD_PLACES,
        tasks: ['research', 'analysis', 'repair', 'rescue', 'transport', 'containment'],
      },
      operation: {
        effects: [
          '시설 현장의 점검·조작·수리 작업을 보조함.',
          '시설의 이상 징후를 살피고 대응 판단을 보조함.',
        ],
        places: OPERATION_PLACES,
        tasks: ['research', 'analysis', 'repair', 'rescue', 'transport', 'containment'],
      },
    },
  },
  {
    id: 'ai-support-system',
    name: '보조 AI 에이전트',
    targets: ['observations', 'records'],
    uses: {
      exploration: {
        effects: ['탐사 관측 자료를 비교·분석하고 대응 판단을 보조함. 물리적인 몸체는 없음.'],
        places: EXPLORATION_PLACES,
        tasks: ['research', 'analysis', 'repair'],
      },
      operation: {
        effects: ['시설 가동 기록과 센서 자료를 분석해 운영 판단을 보조함. 물리적인 몸체는 없음.'],
        places: OPERATION_PLACES,
        tasks: ['research', 'analysis', 'repair'],
      },
    },
  },
  {
    id: 'medical-assistant',
    name: '의료 보조 장치',
    targets: ['people'],
    uses: {
      exploration: {
        effects: ['알려진 의료 절차로 탐사 인원의 생체 상태 확인과 현장 응급 처치를 보조함.'],
        places: EXPLORATION_PLACES,
        tasks: ['research', 'analysis', 'rescue', 'containment'],
      },
      operation: {
        effects: ['시설 내 인원의 건강 상태 점검과 사고·오염 상황의 응급 처치를 보조함.'],
        places: OPERATION_PLACES,
        tasks: ['research', 'analysis', 'rescue', 'containment'],
      },
    },
  },
  {
    id: 'specimen-sealer',
    name: '표본 봉인 장치',
    targets: ['specimen'],
    uses: {
      exploration: {
        effects: ['탐사에서 채집한 표본을 밀봉해 오염과 유출을 줄이고 운반을 보조함.'],
        places: EXPLORATION_PLACES,
        tasks: ['research', 'analysis', 'transport', 'containment'],
      },
      operation: {
        effects: ['시설에서 취급하는 표본을 밀봉·보관하고 교차 오염 방지를 보조함.'],
        places: OPERATION_PLACES,
        tasks: ['research', 'analysis', 'transport', 'containment'],
      },
    },
  },
] as const
export const ARTIFACT_IDS = DEFINITIONS.map((artifact) => artifact.id)
export type ArtifactId = (typeof ARTIFACT_IDS)[number]
export interface ArtifactDefinition {
  readonly id: ArtifactId
  readonly name: string
  readonly uses: Readonly<Partial<Record<EventTrigger, ArtifactUse>>>
  readonly targets: readonly ArtifactTarget[]
}
export const EVENT_ARTIFACTS: readonly ArtifactDefinition[] = DEFINITIONS
