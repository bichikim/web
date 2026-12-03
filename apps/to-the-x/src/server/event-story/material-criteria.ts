export const OBSERVATION_ACCESS = {
  content: 'provided-public-information',
  documents: 'explicit-evidence-required',
  operations: ['compare', 'working-record'],
} as const
export const MATERIAL_CRITERIA = [
  '사건의 사실은 facts·workingRecords를 따른다. question·제목·선택문의 가정은 관점이나 행동이며 관측 사실이 아니다. 결과의 새 발견과 상태 변화는 해당 분기의 ledger를 따른다.',
  '템플릿은 갈등과 알려진 사실이며 장면의 대본은 아니다. 그 사실과 기능 범위 안에서 관측이 드러나는 모습·현장의 움직임·' +
    '일상적인 조작·교신·분위기와 세부 전개를 자유롭게 구성한다. 이런 묘사로 새로운 게임 사실·능력·발견·상태 변화를 확정하지 않는다.',
  'frames는 선택 방침의 후보이며 예방하려는 위험이 이미 발생했다는 뜻은 아니다. 일시적인 관측·준비 동작과 실제 과제 완료·설비 상태 변경도 구분한다.',
  'requirements는 필요한 조건이고 artifacts.effects는 도구의 기능이다. 목록에 있다는 이유만으로 조건 충족이나 사용 대상의 존재를 확정하지 않는다.',
] as const
