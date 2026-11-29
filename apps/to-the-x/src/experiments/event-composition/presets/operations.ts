import type {Preset} from '../types'
export const OPERATIONS_PRESETS: readonly Preset[] = [
  {
    actors: [],
    artifactTargets: ['observations', 'physical'],
    clues: [
      '작동 기록에는 환경이 달라진 뒤에도 수정되지 않은 목표값이 남아 있다.',
      '장치가 멈추는 짧은 순간에 주변의 이상 반응도 잦아든다.',
    ],
    hiddenFact:
      '시스템은 사라진 생존 기반을 유지하려 하며 지금은 그 동작이 현재의 생존을 위협한다.',
    id: 'machine',
    name: '목적을 잃은 장치',
    places: ['rocky', 'icy', 'gas-giant', 'asteroids', 'orbit', 'mothership'],
    priorities: [
      '아직 모르는 보호 목적을 끊지 않도록 반복 실행을 유지하는 조건에서 원인을 조사하고 수정 방향을 정한다.',
      '미확인 보호 기능이 끊길 가능성을 감수하고 현재 이상 반응의 원인으로 의심되는 반복 실행을 중단하는 쪽을 택한다.',
    ],
    publicFact: '오래된 시스템이 주변 상황의 변화와 무관하게 같은 명령을 계속 수행하고 있다.',
    question: '보호 목적을 아직 모르는 명령은 어디까지 유지해야 하는가?',
    taskFacts: {
      repair:
        '반복 명령의 출력은 이어지지만 목표값 조정부는 고장으로 새 입력을 받지 못한다. 수리 대상은 이 조정부다. 목표값 변경만으로 반복 명령을 멈출 수 있는지는 아직 확인되지 않았다.',
    },
    taskPriorities: {
      repair: [
        '반복 명령의 출력은 계속 유지한 채 고장 난 목표값 조정부의 입력 기능을 복구한다.',
        '반복 명령의 출력을 먼저 중단한 채 고장 난 목표값 조정부의 입력 기능을 복구한다.',
      ],
    },
    tasks: ['research', 'analysis', 'repair', 'containment'],
    tensions: [
      '장치를 정지하면 아직 확인하지 못한 보호 기능까지 사라질 수 있다.',
      '수정하기 쉬운 부분과 명령의 의미를 결정하는 부분이 서로 떨어져 있다.',
    ],
    triggers: ['exploration', 'operation'],
  },
  {
    actors: [],
    artifactTargets: ['observations', 'physical'],
    clues: [
      '같은 양을 투입해도 특정 가동 순서에서만 회수량이 달라진다.',
      '폐기물로 분류한 흐름에서 다른 생존 과정의 흔적이 검출된다.',
    ],
    hiddenFact:
      '눈에 띄지 않는 생존 주기가 계측 기준에서 빠져 있으며 단순한 증산으로는 손실을 메울 수 없다.',
    id: 'imbalance',
    name: '순환의 균열',
    places: ['rocky', 'icy', 'asteroids', 'orbit', 'mothership'],
    priorities: [
      '의심되는 흐름도 현재 순환에 포함한 채 누락을 확인한다.',
      '의심되는 흐름은 현재 순환에서 분리한 채 누락을 확인한다.',
    ],
    publicFact: '시설의 개별 계측은 정상인데 자원을 되돌리는 순환 과정에서 누락이 반복된다.',
    question: '측정에 잡히지 않는 과정은 정말 존재하지 않는 것인가?',
    tasks: ['research', 'analysis', 'repair', 'containment'],
    tensions: [
      '가동을 유지한 채 원인을 확인하면 문제도 함께 순환할 수 있다.',
      '가장 효율적으로 보이는 설비가 다른 과정의 회복 여유를 없애고 있을 수 있다.',
    ],
    triggers: ['operation'],
  },
  {
    actors: [],
    artifactTargets: ['observations', 'physical'],
    clues: [
      '고장 기록 없이 설정값이 서로 반대 방향으로 바뀐다.',
      '수동으로 해결한 문제가 다른 구역에서 같은 형태로 나타난다.',
    ],
    hiddenFact: '각 제어기는 서로 다른 생존 목표를 최우선으로 삼아 상대의 조정을 취소하고 있다.',
    id: 'automation',
    name: '엇갈린 최적화',
    places: ['rocky', 'icy', 'asteroids', 'orbit', 'mothership'],
    priorities: [
      '개별 설비의 예외와 자율 판단을 보존하며 연결 간섭을 다룬다.',
      '전체의 공통 기준을 우선해 서로 충돌하는 개별 결정을 제한한다.',
    ],
    publicFact: '자동화 설비가 각자 정상적인 결정을 내리는데 전체 운영은 점점 비효율적으로 변한다.',
    question: '부분의 최선이 전체의 최선이 아닐 때 무엇을 기준으로 삼을 것인가?',
    tasks: ['research', 'analysis', 'repair', 'containment'],
    tensions: [
      '한 기준으로 통일하면 효율은 회복될 수 있지만 중요한 예외를 잃을 수 있다.',
      '문제의 원인을 찾는 동안 자동화를 계속 신뢰할 범위를 정해야 한다.',
    ],
    triggers: ['operation'],
  },
  {
    actors: [],
    artifactTargets: ['observations', 'records'],
    clues: [
      '내용이 지워진 기록의 접근 권한만 계속 갱신되고 있다.',
      '서로 다른 장치에 남은 흔적이 같은 누락 구간을 피해 이어진다.',
    ],
    hiddenFact:
      '기억을 지운 이유는 손상을 숨기기 위해서가 아니라 위험한 결정을 반복하지 않기 위해서였다.',
    id: 'memory',
    name: '누락된 기억',
    places: ['rocky', 'orbit', 'mothership'],
    priorities: [
      '삭제된 구간의 내용이 없는 동안에는 공백 자체를 현재 판단의 증거에서 제외하고 남아 있는 기록을 기준으로 삼는다.',
      '삭제된 구간의 내용이 없어도 공백 자체를 현재 판단의 증거에 포함한다. 없는 결정 내용을 복구하거나 지어내는 것이 아니라 누락의 의미를 분석한다.',
    ],
    publicFact: '운영 기록에 특정 기간이 비어 있고 그 전후의 결정들이 서로 맞지 않는다.',
    question: '기록이 없다는 사실도 현재 판단의 증거가 될 수 있는가?',
    tasks: ['research', 'analysis'],
    tensions: [
      '누락 자체를 증거로 삼으면 현재의 판단을 지탱해 온 믿음이 달라질 수 있다.',
      '남은 기록만 근거로 삼으면 이미 겪었던 위험을 다시 선택할 수 있다.',
    ],
    triggers: ['exploration', 'operation'],
  },
  {
    actors: [],
    artifactTargets: ['observations'],
    clues: [
      '새 설비의 도입 시점과 멀리 떨어진 구역의 이상 기록이 겹친다.',
      '고장 없이 가동되는 설비 주변에 유지 작업이 몰리고 있다.',
    ],
    hiddenFact: '효율을 높였다고 여긴 조정은 유지 부담을 다른 장소와 다음 주기로 옮겼을 뿐이었다.',
    id: 'debt',
    name: '뒤늦게 온 대가',
    places: ['rocky', 'icy', 'asteroids', 'orbit', 'mothership'],
    priorities: [
      '지금 의존하는 운영 편의를 보존하며 부담의 발생 구간을 다룬다.',
      '다른 구역과 다음 주기로 부담을 넘기지 않도록 현재 운영 방식을 재검토한다.',
    ],
    publicFact: '유용하게 쓰던 운영 방식이 다른 구역에서 알 수 없는 부담을 만들고 있다.',
    question: '문제의 위치를 옮기는 것과 문제를 해결하는 것은 어떻게 구분되는가?',
    taskFacts: {
      transport:
        '현장에 미리 배정된 정비용 화물을 요청 구역까지 인도해야 한다. 운송할 화물은 플레이어가 자유롭게 쓸 수 있는 보유 자원이 아니다.',
    },
    taskPriorities: {
      transport: [
        '현재의 운송 순서와 배치 방식을 그대로 유지해 맡겨진 정비용 화물을 인도한다.',
        '현재의 운송 순서와 배치 방식을 따르지 않고 재배치해 맡겨진 정비용 화물을 인도한다.',
      ],
    },
    tasks: ['analysis', 'repair', 'transport', 'containment'],
    tensions: [
      '문제를 바로잡으면 당장 의존하던 편의도 함께 줄어들 수 있다.',
      '어디까지를 같은 운영 체계의 책임으로 볼지 정하기 어렵다.',
    ],
    triggers: ['operation'],
  },
  {
    actors: [],
    artifactTargets: ['observations', 'communication'],
    clues: [
      '안전 표시가 있는 구역과 실제 생존 반응의 위치가 엇갈린다.',
      '문을 열기 위한 인증보다 문을 계속 닫아 두는 인증이 더 자주 갱신된다.',
    ],
    hiddenFact:
      '격리 기준이 바뀐 생존 환경을 따라가지 못해 보호 대상과 위험 대상을 뒤바꿔 분류하고 있다.',
    id: 'quarantine',
    name: '선의를 가두는 문',
    places: ['rocky', 'icy', 'orbit', 'mothership'],
    priorities: [
      '경고와 생존 반응이 어긋난 동안에도 닫힌 경계는 반드시 유지해야 한다는 기준을 채택한다.',
      '경고와 생존 반응이 어긋나면 같은 닫힌 경계를 열어야 한다는 기준을 채택한다. 경계를 유지한 채 재검토하는 방침은 택하지 않는다.',
    ],
    publicFact: '보호를 위해 닫힌 구역에서 도움 요청과 안전 경고가 동시에 전해진다.',
    question: '보호를 위한 규칙이 보호 대상을 해칠 때 그 규칙은 누구를 위한 것인가?',
    tasks: ['research', 'analysis', 'rescue', 'containment'],
    tensions: [
      '도움을 서두르면 확인하지 못한 위험을 퍼뜨릴 수 있다.',
      '검증을 계속할수록 보호하려던 대상이 더 큰 부담을 견뎌야 한다.',
    ],
    triggers: ['operation'],
  },
  {
    actors: [],
    artifactTargets: ['observations', 'biosignals'],
    clues: [
      '관리 장치가 멈춘 구역에서 오히려 순환이 안정돼 있다.',
      '유용해 보이는 자원 주변에 의도적으로 비워 둔 영역이 남아 있다.',
    ],
    commitments: ['재가동은 필요하지 않다고 판단한다.', '재가동이 필요하다고 판단한다.'],
    hiddenFact:
      '이곳의 균형은 개별 자원을 최대한 생산하는 것이 아니라 서로의 성장을 제한하는 관계에서 나온다.',
    id: 'stewardship',
    name: '남겨진 정원',
    places: ['rocky', 'icy', 'orbit'],
    priorities: [
      '관리 장치가 멈춰 있어도 순환이 안정돼 있으면 재가동은 필요하지 않다는 판단을 채택한다.',
      '관리 장치가 멈춰 있으면 순환이 안정돼 있어도 재가동이 필요하다는 판단을 채택한다.',
    ],
    publicFact: '돌보는 이가 사라진 생존 구역이 예상과 달리 자기 균형을 유지하고 있다.',
    question: '돌본다는 것은 언제 개입하고 언제 지켜보는 일인가?',
    taskCommitments: {
      repair: ['기능을 복구하되 정지 상태를 유지한다.', '기능을 복구하고 재가동한다.'],
    },
    taskFacts: {
      repair:
        '관리 장치는 고장으로 재가동할 수 없다. 작동 기능을 복구해도 자동으로 재가동되지는 않는다.',
    },
    taskPriorities: {
      repair: [
        '관리 장치의 작동 기능은 복구하되 정지 상태를 유지해 스스로 유지되는 기존 균형을 보존한다.',
        '관리 장치의 작동 기능을 복구하고 재가동해 관리가 사라진 구간에 다시 개입한다.',
      ],
    },
    tasks: ['research', 'analysis', 'repair', 'containment'],
    tensions: [
      '생산량을 높이려는 조정이 현재의 균형을 깨뜨릴 수 있다.',
      '손대지 않는 선택은 아직 보지 못한 취약점도 그대로 남긴다.',
    ],
    triggers: ['exploration', 'operation'],
  },
]
