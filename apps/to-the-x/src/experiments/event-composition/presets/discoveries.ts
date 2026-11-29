import type {Preset} from '../types'
export const DISCOVERIES_PRESETS: readonly Preset[] = [
  {
    actors: [],
    artifactTargets: ['observations', 'biosignals'],
    clues: [
      '위험이 약해지는 구간에서 주변 생존 반응도 함께 줄어든다.',
      '서로 관계없어 보이는 변화가 같은 주기를 따른다.',
    ],
    hiddenFact: '위험 요소는 외부에서 들어온 방해물이 아니라 다른 과정이 유지되는 조건의 일부다.',
    id: 'dependency',
    name: '뜻밖의 의존 관계',
    places: ['rocky', 'icy', 'gas-giant', 'asteroids', 'orbit', 'mothership'],
    priorities: [
      '생존 반응이 유지되는 상태를 허용 여부의 기준으로 채택한다. 위험 현상이 남더라도 생존 과정의 연속성을 깨뜨리는 대응은 배제한다.',
      '위험 노출이 줄어드는 상태를 허용 여부의 기준으로 채택한다. 생존 반응이 줄어들 가능성을 감수하고 위험을 남겨 두는 대응은 배제한다.',
    ],
    publicFact: '위험해 보이는 현상 가까이에서 다른 생존 과정이 안정되는 패턴이 관측된다.',
    question: '위험을 없애는 것과 살아갈 조건을 지키는 것은 언제 충돌하는가?',
    tasks: ['research', 'analysis', 'containment'],
    tensions: [
      '위험을 완전히 제거하면 의존하던 기반도 함께 사라질 수 있다.',
      '관계를 이해하는 동안 위험을 어느 범위까지 허용할지 정해야 한다.',
    ],
    triggers: ['exploration', 'operation'],
  },
  {
    actors: [],
    artifactTargets: ['observations'],
    clues: [
      '응답에는 방금 보낸 신호에 없던 작은 차이가 섞여 있다.',
      '발신 위치를 좁힐수록 서로 다른 방향의 흔적이 함께 강해진다.',
    ],
    hiddenFact:
      '응답은 지성을 가진 누군가의 말이 아니라 여러 시점의 흔적이 환경에 겹쳐 기록된 것이다.',
    id: 'echo',
    name: '되돌아오는 목소리',
    places: ['rocky', 'icy', 'gas-giant', 'asteroids', 'orbit'],
    priorities: [
      '기존 관측 기준을 유지하며 응답의 차이를 비교한다.',
      '관측 자체의 영향을 먼저 확인하도록 관측 방식을 바꿔 응답을 살핀다.',
    ],
    publicFact: '관측 장비가 보낸 신호와 닮은 응답이 설명되지 않는 위치에서 돌아온다.',
    question: '응답처럼 보이는 현상을 이해하려면 먼저 상대가 있다고 믿어야 하는가?',
    tasks: ['research', 'analysis'],
    tensions: [
      '신호를 더 보내면 아직 읽지 못한 흔적을 덮을 수 있다.',
      '응답을 대화로 가정하면 관측의 기준 자체가 달라질 수 있다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: ['드론'],
    artifactTargets: ['observations', 'physical'],
    clues: [
      '가까이 다가가도 반응이 없지만 관측 장비를 바꾸면 미세한 신호가 나온다.',
      '드론 사이의 빈 구간이 자원 분포와는 다른 규칙을 따른다.',
    ],
    hiddenFact: '드론은 자원 자체가 아니라 주변 환경의 특정 변화에 반응하도록 남겨진 보호 체계다.',
    id: 'sleepers',
    name: '깨어나지 않은 수호자',
    places: ['rocky', 'icy', 'asteroids', 'orbit'],
    priorities: [
      '반응 조건을 모르는 동안에는 드론 사이의 빈 구간으로 직접 접근하지 않고 현재 위치에서 관측하며 대응한다.',
      '반응 조건을 모르는 동안에도 드론 사이의 빈 구간으로 직접 접근하며 대응한다. 원거리 관측만 하는 방침은 택하지 않는다.',
    ],
    publicFact: '활동을 멈춘 드론들이 자원 지점 주변에서 같은 방향을 향하고 있다.',
    question: '잠든 위협을 건드리지 않고 그 목적을 알아낼 수 있는가?',
    tasks: ['research', 'analysis', 'containment'],
    tensions: [
      '자원을 확인하려는 관측이 드론의 반응 조건을 건드릴 수 있다.',
      '위험을 봉쇄하려면 무엇을 지키는 장치인지 먼저 이해해야 한다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: [],
    artifactTargets: ['observations', 'biosignals', 'subsurface', 'terrain'],
    clues: [
      '생존 반응과 얼음의 균열이 서로 다른 속도로 이동한다.',
      '신호의 간격은 주변 온도보다 관측 장비의 작동에 더 민감하다.',
    ],
    hiddenFact: '반응은 한 개체가 아니라 서로 다른 생존 단계가 이어지는 집단 과정에서 나온다.',
    id: 'biosignature',
    name: '얼음 속의 맥박',
    places: ['icy'],
    priorities: [
      '미확인 생존 과정에 간섭하지 않도록 기존 신호를 보존하며 살핀다.',
      '실제 생명 반응인지 구분하도록 관측 조건을 달리해 신호를 검증한다.',
    ],
    publicFact: '두꺼운 얼음 아래에서 생존 반응처럼 보이는 규칙적인 변화가 관측된다.',
    question: '규칙적인 반응만으로 하나의 생명이 있다고 판단할 수 있는가?',
    taskFacts: {
      rescue:
        '탐사 장비가 작동하면 얼음 아래 반응이 약해지는 구간이 확인됐다. 보호 대상은 반응이 약해지는 전체 구간의 현장 조건이다. ' +
        '이 구간 전체에서 장비 간섭과 탐사 접근을 통제해 반응이 이어지는 조건을 확보해야 하며, 반응의 정체는 아직 확인되지 않았다.',
    },
    taskPriorities: {
      rescue: [
        '기존 반응 조건을 바꾸지 않고, 간섭하는 장비와 접근 동선을 반응 구간 밖으로 분리해 현장을 보호한다.',
        '관측 조건을 달리해 반응이 유지되는 범위를 확인하고, 그 범위에 맞춰 장비 작동과 접근 경계를 조정해 현장을 보호한다.',
      ],
    },
    tasks: ['research', 'analysis', 'rescue'],
    tensions: [
      '관측을 선명하게 하려는 접근이 반응을 유지하는 조건을 바꿀 수 있다.',
      '구조 대상이라고 판단하기 전에 무엇을 하나의 생명으로 볼지 확인해야 한다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: ['다른 외계인'],
    artifactTargets: ['observations'],
    clues: [
      '플레이어가 관측 범위를 좁히면 상대의 응답 범위가 넓어진다.',
      '단순하게 보낸 신호보다 관측을 멈춘 순간에 더 뚜렷한 변화가 생긴다.',
    ],
    hiddenFact: '상대는 언어가 아니라 서로의 관측 방식을 바꾸는 과정을 의사소통으로 받아들인다.',
    id: 'mirror',
    name: '서로를 비추는 신호',
    places: ['rocky', 'icy', 'gas-giant', 'orbit'],
    priorities: [
      '상대의 응답 범위가 달라져도 자기 관측 범위는 바꾸지 않고 고정한 채 일관된 응답을 보낸다.',
      '상대의 응답 범위가 달라지면 그에 맞춰 자기 관측 범위를 변경하며 뜻을 확인한다.',
    ],
    publicFact: '서로의 관측에 반응하는 신호가 이어지지만 어느 쪽도 상대의 뜻을 확신하지 못한다.',
    question: '서로 다른 감각으로 같은 뜻을 나눌 수 있는가?',
    tasks: ['research', 'analysis', 'negotiation'],
    tensions: [
      '의도를 설명하려는 행동이 상대의 관측 조건을 방해할 수 있다.',
      '응답을 기다리는 시간이 상대에게는 또 다른 신호일 수 있다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: [],
    artifactTargets: ['observations', 'records', 'text'],
    clues: [
      '핵심 부품보다 주변 연결에 더 많은 주석이 남아 있다.',
      '기록을 검증할수록 누락된 조건의 위치만 선명해진다.',
    ],
    hiddenFact:
      '설계의 생략은 기술 부족 때문이 아니라 그 환경에서만 성립하는 유지 조건을 당연하게 여겼기 때문이다.',
    id: 'inheritance',
    informationRisk: '검증에 필요한 조작이 원본 기록을 훼손할 수 있다.',
    name: '버려진 설계도',
    places: ['rocky', 'icy', 'asteroids', 'orbit'],
    priorities: [
      '유지 조건을 아직 모르는 동안에도 이 기록을 다른 환경에 옮길 설계 후보로 인정한 상태에서 검토한다. 실제 이식 성공을 뜻하지는 않는다.',
      '유지 조건을 아직 모르는 동안에는 이 기록을 다른 환경에 옮길 설계 후보로 인정하지 않은 상태에서 검토한다.',
    ],
    publicFact: '작동 가능한 기술 기록이 발견되지만 중요한 설계 근거만 빠져 있다.',
    question: '작동 원리를 안다는 것과 계속 유지할 수 있다는 것은 같은가?',
    taskFacts: {
      repair: '현장에는 기록과 같은 구조의 작동을 멈춘 장치가 있다. 수리 대상은 이 장치다.',
    },
    tasks: ['research', 'analysis', 'repair'],
    tensions: [
      '보이는 구조를 재현해도 보이지 않는 유지 조건까지 옮길 수 있는지는 알 수 없다.',
      '검증에 필요한 조작이 원본 기록을 훼손할 수 있다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: [],
    artifactTargets: ['observations', 'records'],
    clues: [
      '가장 오래된 기록과 방금 수집한 기록의 손상 형태가 같다.',
      '관측 위치가 바뀌면 흔적의 시간 순서도 바뀐다.',
    ],
    hiddenFact: '흔적은 새로운 활동이 아니라 환경을 통과하며 형태가 바뀌는 오래된 사건의 잔향이다.',
    id: 'quiet',
    name: '꺼지지 않는 흔적',
    places: ['gas-giant', 'icy', 'asteroids'],
    priorities: [
      '기존 기록의 비교 가능성을 보존하며 관측 기준을 고정한다.',
      '새롭게 드러나는 차이를 우선해 위치별 관측을 개별 기준으로 유지한다.',
    ],
    publicFact: '활동원이 보이지 않는 곳에서 오래된 변화의 흔적이 계속 새로 기록된다.',
    question: '새롭게 관측됐다는 사실이 새로운 일이 벌어졌다는 뜻인가?',
    tasks: ['research', 'analysis'],
    tensions: [
      '변화를 바로 활동으로 해석하면 존재하지 않는 원인을 찾게 될 수 있다.',
      '관측을 늘리는 일이 오히려 이전 기록과의 비교를 어렵게 만들 수 있다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: [],
    artifactTargets: ['observations', 'text', 'terrain'],
    clues: [
      '표지의 방향은 다르지만 각 표지가 기록한 주변 변화는 일치한다.',
      '관측할 때 쓰지 않던 장비 기준이 오래된 표지에 반복해서 나타난다.',
    ],
    hiddenFact: '표지들은 거짓 정보를 담은 것이 아니라 서로 다른 운용 조건에서 작성된 것이다.',
    id: 'beacon',
    name: '길을 잃은 표지',
    places: ['rocky', 'icy', 'asteroids', 'orbit'],
    priorities: [
      '현재 표지의 방향이 서로 다르더라도 각 표지의 기존 방향을 유지해야 한다는 기준을 채택한다.',
      '현재 표지의 방향이 서로 다르면 각 표지를 하나의 공통 방향으로 바꿔야 한다는 기준을 채택한다. 방향을 그대로 두고 범례만 합치는 판단은 택하지 않는다.',
    ],
    publicFact: '앞서 이동한 이들이 남긴 표지가 서로 다른 방향을 안전한 길로 가리킨다.',
    question: '좋은 안내는 하나의 정답을 가리켜야 하는가, 조건을 함께 남겨야 하는가?',
    taskFacts: {
      repair:
        '표지의 방향 고정부가 손상돼 안내 방향을 안정적으로 고정하지 못한다. 현재 가리키는 방향은 확인되어 있으며 수리 대상은 고정부다.',
      transport:
        '맡겨진 운송물을 정해진 인도 지점에 전달해야 한다. 표지들은 같은 인도 지점으로 향하는 서로 다른 경로를 안내한다.',
    },
    taskPriorities: {
      repair: [
        '각 표지의 현재 방향은 그대로 유지한 채 손상된 방향 고정부를 복구한다. 수리하면서 안내 방향을 바꾸지 않는다.',
        '각 표지의 안내 방향을 하나의 공통 방향으로 바꾸고 손상된 방향 고정부를 복구해 그 방향으로 고정한다.',
      ],
      transport: [
        '운용 조건별로 각 표지가 가리키는 기존 경로를 따로 유지해 맡겨진 운송물을 인도한다.',
        '운용 조건별 기존 경로를 따로 유지하지 않고 하나의 공통 경로로 통일해 맡겨진 운송물을 인도한다.',
      ],
    },
    tasks: ['analysis', 'repair', 'transport'],
    tensions: [
      '안내를 하나로 통합하면 특정 조건에만 필요한 정보가 사라질 수 있다.',
      '길을 바로잡는 동안 뒤따르는 이들이 기존 안내를 사용할 수 있다.',
    ],
    triggers: ['exploration'],
  },
]
