const EXAMPLES = [
  {
    given: {
      facts: ['같은 위치의 두 관측값이 어긋나며 원인은 확인되지 않았다.'],
      phase: 'situation',
    },
    passage:
      '같은 위치를 가리키는 두 관측값이 화면에 나란히 떠 있었다. 기록을 포개 봐도 어긋난 부분은 그대로 남았다.',
  },
  {
    given: {
      action: '교신을 유지한다.',
      phase: 'outcome',
      result: '답신을 얻지 못했다. 추가 손실은 없다.',
    },
    passage:
      '호출이 끝나도 승무원은 수신기를 끄지 않았다. “한 번만 더.” 같은 신호를 다시 보냈지만, 기다리던 답신은 오지 않았다.',
  },
] as const

export const NARRATION_REFERENCE = [
  '다음 예시는 문체 참고용이다. 실제 사건의 사실·선택·결과나 응답 형식이 아니다. 예시의 소재와 문장 틀을 옮기지 않고 ' +
    '현재 사건에 맞게 쓴다. 모든 장면에 같은 문체나 대화를 넣을 필요는 없다.',
  '<style_reference>',
  JSON.stringify(EXAMPLES),
  '</style_reference>',
].join('\n')
