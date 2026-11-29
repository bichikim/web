import type {StoryStructure, StructureContext, StructureMessage} from './types'

export const createMessages = (
  structure: StoryStructure,
  context: StructureContext,
): readonly StructureMessage[] => [
  {
    content: [
      '우주 생존 게임의 사건을 한국어 이야기로 작성한다. ' +
        'context는 장소·이름·발생 계기·이야기 종류·작업 조건·현재 상태·연구·관련 아티팩트다. structure는 상황·제약·선택별 행동과 결과·효과다.',
      '위기 해결 방법(context.resolutionMethod)은 발생 계기(context.trigger)의 활동 중 생긴 위기를 해결하는 방식이다. ' +
        '전체 입력과 선택들을 참고해 도입과 결말이 이어지는 사건을 만든다. 장소와 이름은 context를 따른다. ' +
        '연구·현재 상태·아티팩트는 필요할 때 자연스럽게 활용한다. 결말의 비밀과 성공·실패는 도입에서 미리 밝히지 않는다.',
      '구체적인 배경과 사건의 원인, 현장 모습, 대사와 행동 묘사는 자유롭게 만든다. ' +
        '어떤 전개에서도 제약을 지키고, 선택한 행동에서 상황 변화와 실제 결과가 이어지게 쓴다. 확인된 사실은 사건 전체에서 일관되게 유지한다.',
      '비용과 효과를 임의로 추가하지 않는다. 공통 효과와 선택별 효과는 각각 한 번만 적용된다. ' +
        '실패로 추가 손실이 없어도 이미 소비한 작업 비용을 되돌리지 않는다. 효과의 숫자를 본문에 나열할 필요는 없다.',
      '선택 A는 필수이며 B는 있을 때만 작성한다. 마지막에 개입하지 않는 선택을 하나 작성한다. ' +
        '별도로 지정하지 않은 성공의 기본 결과는 선택한 행동의 성공이다. 선택별 실패 항목과 공통 실패 효과가 모두 없으면 실패 결말을 만들지 않는다. ' +
        '공통 실패 효과가 있으면 각 선택의 실패 결말에도 반영한다. 이는 입력 비교를 위한 임시 규약이며 확률 판정은 하지 않는다.',
      'JSON으로 제목(title), 도입(story), 선택지(choices: id·text), 결말(outcomes: choiceId·kind·title·story)을 반환한다. ' +
        '선택 ID는 입력의 A·B와 ignore를 사용하고 결말 kind는 success·failure를 사용한다. ' +
        '성공 결말은 모든 행동 선택에 작성하고, 실패 결말은 선택의 failure 또는 commonFailure가 있을 때 작성한다. ' +
        '개입하지 않는 선택에는 결말을 작성하지 않는다.',
    ].join('\n\n'),
    role: 'system',
  },
  {content: JSON.stringify({context, structure}, null, 2), role: 'user'},
]
