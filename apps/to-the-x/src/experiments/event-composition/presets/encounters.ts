import type {Preset} from '../types'
export const ENCOUNTERS_PRESETS: readonly Preset[] = [
  {
    actors: ['앞서간 우리 팀', '다른 외계인'],
    artifactTargets: ['observations', 'communication'],
    clues: [
      '신호의 배경에는 서로 다른 호흡 간격처럼 보이는 잡음이 겹쳐 있다.',
      '구조 요청은 거주 구역이 아니라 접근하기 힘든 장소를 가리킨다.',
    ],
    hiddenFact:
      '신호를 보내는 대상은 자신을 구해 달라는 것이 아니라 자신이 돌보는 다른 생명들을 지키려 한다.',
    id: 'signal',
    name: '기다리는 구조 신호',
    places: ['rocky', 'icy', 'asteroids', 'orbit'],
    priorities: [
      '요청에 명시된 대상만 도움의 대상으로 인정한다. 요청에 명시되지 않은 생존 반응은 대응 범위에서 제외한다.',
      '요청에 명시되지 않았어도 관측된 생존 반응을 도움의 대상으로 인정하고 대응 범위에 포함한다.',
    ],
    publicFact:
      '같은 위치에서 구조 요청이 반복되지만 응답을 보낼 때마다 구조 대상의 설명이 달라진다.',
    question: '도움을 청하는 목소리와 실제로 도움이 필요한 대상은 같은가?',
    tasks: ['analysis', 'rescue', 'transport', 'negotiation'],
    tensions: [
      '접근 경로를 넓히면 숨겨진 대상까지 위험에 노출될 수 있다.',
      '요청자가 설명한 환경과 실제 관측이 달라 구조 대상이 어느 조건에 있는지 불분명하다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: ['앞서간 우리 팀', '다른 외계인'],
    artifactTargets: ['observations', 'communication', 'people', 'records'],
    clues: [
      '기록의 시각은 일치하지만 같은 물체의 위치가 다르게 표시된다.',
      '모든 증언에서 특정 순간만 똑같이 누락돼 있다.',
    ],
    hiddenFact: '서로 다른 감각 체계로 관측한 기록이어서 각 증언은 자기 기준에서 사실이다.',
    id: 'testimony',
    name: '서로 다른 증언',
    places: ['rocky', 'icy', 'asteroids', 'orbit'],
    priorities: [
      '이미 공개한 증언도 모두의 대조 동의가 있어야 판단 근거로 채택한다.',
      '이미 공개한 증언은 모두의 대조 동의가 없어도 판단 근거로 채택한다.',
    ],
    publicFact: '같은 사고를 목격했다는 이들이 서로 양립할 수 없는 기록을 내놓는다.',
    question: '같은 사건을 다르게 기억한다는 이유만으로 누군가가 거짓말을 한 것인가?',
    tasks: ['analysis', 'negotiation'],
    tensions: [
      '한쪽의 기록만 채택하면 다른 쪽의 신뢰를 잃을 수 있다.',
      '기록을 대조하는 행위를 비난으로 받아들이는 대상이 있다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: ['앞서간 우리 팀', '다른 외계인'],
    artifactTargets: ['observations', 'communication', 'people', 'biosignals', 'terrain'],
    clues: [
      '생존 신호마다 필요한 차폐 방식이 다르다.',
      '표시된 집결지와 실제 생존 반응이 겹치지 않는다.',
    ],
    hiddenFact: '대상마다 필요한 생존 환경이 달라 수용 공간만 확보해서는 모두를 지킬 수 없다.',
    id: 'rescue',
    name: '한정된 구조 능력',
    places: ['rocky', 'icy', 'asteroids', 'orbit'],
    priorities: [
      '먼저 확인된 구조 요청부터 대응하며 요청 순서를 존중한다.',
      '생존 조건에 맞는 지원을 우선해 요청 순서 대신 적합성을 기준으로 대응한다.',
    ],
    publicFact: '위험 구역에 고립된 생존자들이 서로 다른 방향에서 도움을 요청한다.',
    question: '도움의 순서를 정하는 기준은 누구의 생존 조건을 중심에 두는가?',
    taskFacts: {
      rescue:
        '위험 구역 밖에 구조팀이 쓸 임시 보호 공간이 있고, 수송 수단은 한 번에 한 요청 지점씩 운용할 수 있다. ' +
        '이번에 확인된 모든 구조 요청 대상을 실제로 인계해 보호 공간으로 옮기고 생존이 유지되는 조건을 확보해야 전체 구조가 완료된다. ' +
        '보호 공간은 구획별 기본 환경을 조정할 수 있지만, 대상에게 맞는지는 현장에서 확인해야 한다.',
    },
    taskPriorities: {
      rescue: [
        '확인된 요청 순서대로 구조 수단을 투입해 대상을 보호 공간으로 옮기고 생존 조건을 확보한다. 먼저 온 요청을 뒤로 미루지 않는다.',
        '현장에서 확인한 생존 조건에 맞춰 투입 지점을 정하고, 대상을 보호 공간으로 옮겨 생존 조건을 확보한다. 요청 순서보다 지원 적합성을 우선한다.',
      ],
    },
    tasks: ['rescue', 'transport'],
    tensions: [
      '안전한 대상을 먼저 옮기면 남은 대상에게 접근할 길이 좁아질 수 있다.',
      '서로 다른 생존 조건을 하나의 수용 공간에 동시에 맞추기 어렵다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: ['앞서간 우리 팀', '다른 외계인'],
    artifactTargets: ['observations', 'communication'],
    clues: [
      '약속에 첨부된 지도와 현재 관측한 지형이 다르다.',
      '요청자는 계약 문구보다 함께 보관된 생활 기록을 더 중요하게 여긴다.',
    ],
    hiddenFact:
      '약속을 맺었던 시점과 지금의 환경이 달라 현재 조건을 살피지 않고 원래 방식대로 이행하면 상대의 기반을 해칠 수 있다.',
    id: 'promise',
    name: '남겨진 약속',
    places: ['rocky', 'icy', 'asteroids', 'orbit'],
    priorities: [
      '생활 기록에 따른 해석이 기존 문구와 충돌해도, 기존 문구를 이행 판단의 필수 기준으로 유지하며 예외를 인정하지 않는다.',
      '생활 기록에 따른 해석이 기존 문구와 충돌하면, 기존 문구를 이행 판단의 필수 기준으로 삼지 않고 현재 생존 조건에 맞춘 예외를 인정한다.',
    ],
    publicFact:
      '앞서 떠난 이들이 남긴 약속을 근거로 플레이어에게 맡겨진 일을 이어 달라는 요청이 온다. 요청에는 약속의 원문과 함께 보관된 생활 기록이 첨부돼 있다.',
    question: '상황이 달라졌을 때 약속을 지킨다는 것은 문구를 따르는 일인가?',
    taskFacts: {
      transport:
        '요청자가 준비한 구호 화물을 현장의 인도 지점까지 전달해야 한다. 이 화물은 플레이어의 보유 자원에서 꺼내는 물자가 아니다.',
    },
    tasks: ['research', 'transport', 'negotiation'],
    tensions: [
      '약속의 의미를 다시 해석하면 약속을 어겼다고 여기는 이들이 생길 수 있다.',
      '기록을 존중하는 것과 현재 생존을 지키는 것이 충돌한다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: ['앞서간 우리 팀', '다른 외계인', '드론'],
    artifactTargets: ['observations', 'communication'],
    clues: [
      '식별 신호는 익숙하지만 응답 방식은 처음 보는 것이다.',
      '대상은 같은 사건에서 플레이어가 중요하게 여기지 않았던 장면을 기억한다.',
    ],
    hiddenFact:
      '이 대상의 정체는 보존된 기록과 현재의 경험이 섞여 있어 과거 관계만으로 판단할 수 없다.',
    id: 'return',
    name: '과거 선택의 귀환',
    places: ['rocky', 'icy', 'asteroids', 'orbit'],
    priorities: [
      '익숙한 접촉 흔적을 신뢰의 출발점으로 삼아 상대를 대한다.',
      '현재의 차이를 우선해 과거의 접촉 흔적만으로 상대를 판단하지 않는다.',
    ],
    publicFact: '이전에 접촉한 적 있다는 흔적을 가진 대상이 낯선 모습으로 접근한다.',
    question: '기억과 모습이 달라진 상대에게 이전의 관계는 어떤 의미를 갖는가?',
    tasks: ['analysis', 'rescue', 'negotiation'],
    tensions: [
      '과거의 신뢰를 그대로 적용하면 지금의 차이를 놓칠 수 있다.',
      '기억의 불일치를 확인하는 과정이 상대에게 배신처럼 보일 수 있다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: ['다른 외계인'],
    artifactTargets: ['observations', 'communication'],
    clues: [
      '경계 표시는 천체가 아니라 주기적으로 바뀌는 흐름을 따라 움직인다.',
      '경고 신호는 플레이어의 존재보다 장비의 작동에 반응한다.',
    ],
    hiddenFact: '상대는 물질이 아니라 이동하는 생태 흐름 자체를 생활 기반으로 삼고 있다.',
    id: 'boundary',
    name: '보이지 않는 경계',
    places: ['rocky', 'icy', 'asteroids', 'orbit'],
    priorities: [
      '상대의 경계 주장을 존중해 접근 방식을 제한한다.',
      '경계가 뜻하는 실제 이용 조건을 먼저 확인하며 접근의 근거를 검토한다.',
    ],
    publicFact: '빈 공간처럼 보이던 영역에 접근하자 소유권을 주장하는 신호가 들어온다.',
    question: '아무것도 없는 것처럼 보이는 곳을 자유롭게 이용해도 되는가?',
    tasks: ['analysis', 'negotiation', 'containment'],
    tensions: [
      '통과하기 쉬운 경로가 상대에게는 생활 기반의 일부일 수 있다.',
      '접근을 멈춰도 이미 시작된 관측이 영향을 남기고 있을 수 있다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: ['앞서간 우리 팀', '다른 외계인'],
    artifactTargets: ['observations', 'communication', 'people'],
    clues: [
      '상대가 작성한 정착 지도에는 플레이어가 무시한 계절 변화가 강조돼 있다.',
      '서로의 관측 자료가 같은 장소에 상반된 평가를 내리고 있다.',
    ],
    hiddenFact: '두 집단은 같은 자원을 필요로 하지만 서로 다른 시기에 이용하면 공존할 여지가 있다.',
    id: 'migration',
    name: '엇갈린 이주로',
    places: ['rocky', 'icy', 'asteroids', 'orbit'],
    priorities: [
      '관측 평가가 엇갈린 동안에도 이곳을 공동 정착 후보지로 인정한 상태에서 협의한다.',
      '관측 평가가 엇갈린 동안에는 이곳을 공동 정착 후보지로 인정하지 않은 상태에서 협의한다.',
    ],
    publicFact: '다른 이주 집단이 같은 곳을 다음 생존 거점으로 삼으려 하고 있다.',
    question: '같은 곳을 원한다는 사실이 반드시 같은 방식으로 살아야 한다는 뜻인가?',
    tasks: ['analysis', 'rescue', 'transport', 'negotiation'],
    tensions: [
      '빠른 합의는 관측의 빈틈을 남기고 늦은 합의는 서로의 신뢰를 소모할 수 있다.',
      '당장 편한 배분이 다음 주기의 생존을 불리하게 만들 수 있다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: ['앞서간 우리 팀', '다른 외계인'],
    artifactTargets: ['observations', 'people'],
    clues: [
      '공개된 채취 기록과 남은 자원의 분포가 맞지 않는다.',
      '정상 작동하는 채취 장치들이 서로의 측정을 방해하고 있다.',
    ],
    hiddenFact: '각 집단의 합리적인 비축이 겹쳐 자원 흐름을 불안정하게 만들고 있다.',
    id: 'commons',
    name: '공유지의 역설',
    places: ['rocky', 'asteroids', 'orbit'],
    priorities: [
      '자기 집단의 비축 여유를 지키는 범위에서 공동 이용을 검토한다.',
      '공동 흐름의 회복을 우선해 자기 이용 방식도 조정 대상으로 놓는다.',
    ],
    publicFact: '여러 집단이 함께 이용하는 자원 지점에서 서로의 채취를 경계하는 흔적이 보인다.',
    question: '각자에게 합리적인 선택을 모으면 모두에게도 합리적인 결과가 되는가?',
    tasks: ['analysis', 'transport', 'negotiation'],
    tensions: [
      '자신의 기록을 먼저 공개하는 집단이 협상에서 불리해질 수 있다.',
      '비축을 줄이면 신뢰는 얻을 수 있지만 안전 여유를 내놓아야 한다.',
    ],
    triggers: ['exploration'],
  },
  {
    actors: ['다른 외계인'],
    artifactTargets: ['observations', 'communication', 'physical'],
    clues: [
      '가치가 높아 보이는 물품은 그대로 돌아오고 평범한 물품의 위치만 바뀐다.',
      '같은 제안도 응답의 순서에 따라 다른 신호를 받는다.',
    ],
    hiddenFact: '상대가 요구하는 것은 물건의 소유가 아니라 일정한 순서로 서로 돌보는 관계다.',
    id: 'trade',
    name: '침묵의 교역',
    places: ['rocky', 'asteroids', 'orbit'],
    priorities: [
      '제안의 뜻이 불분명한 동안에는 상대의 물체 배치 순서를 응답 규칙으로 채택하지 않는다.',
      '제안의 뜻이 불분명해도 상대의 물체 배치 순서를 응답 규칙으로 채택한다.',
    ],
    publicFact: '말이나 화폐 대신 물체의 배치와 이동으로 의사를 전하는 교역 제안이 도착한다.',
    question: '서로의 가치를 이해하기 전에 공정한 교환을 약속할 수 있는가?',
    taskPriorities: {
      transport: [
        '제안의 뜻이 불분명해도 기존 인도 순서를 유지해 운송 대상을 전달한다. 상대의 물체 배치 순서로 인도 순서를 바꾸지는 않는다.',
        '제안의 뜻이 불분명해도 기존 인도 순서 대신 상대의 물체 배치 순서로 인도 순서를 바꿔 운송 대상을 전달한다.',
      ],
    },
    tasks: ['analysis', 'transport', 'negotiation'],
    tensions: [
      '효율적으로 한꺼번에 처리하는 행동이 상대에게는 거래의 거절일 수 있다.',
      '이해하지 못한 방식으로 동의하면 예상하지 못한 의무가 생길 수 있다.',
    ],
    triggers: ['exploration'],
  },
]
