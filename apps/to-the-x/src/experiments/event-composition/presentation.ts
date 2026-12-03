import type {ComposedEvent, CompositionIssue, Outcome, OutcomeKind} from './types'
export const ISSUE_NAMES: Readonly<Record<CompositionIssue, string>> = {
  compatibility: '장소와 위기 해결 방법가 맞지 않음',
  deadline: '기한 안에 완료할 수 없음',
  input: '입력값을 확인해 주세요',
}
export const OUTCOME_NAMES: Readonly<Record<OutcomeKind, string>> = {
  closed: '종료',
  failure: '실패',
  partial: '중간',
  success: '성공',
}
export const outcomeCondition = (event: ComposedEvent, outcome: Outcome): string => {
  const {condition} = outcome
  const work = `${event.task.unit} ≥ ${Math.ceil(event.work.amount * condition.fraction)}`
  if (condition.kind === 'completion') {
    return [
      work,
      `최소 소요 턴 ${condition.minimumTurns}`,
      ...(condition.deadline === null ? [] : [`기한 ≤ ${condition.deadline}`]),
    ].join(' · ')
  }
  return [`기한 ${condition.deadline}`, ...(condition.fraction > 0 ? [work] : [])].join(' · ')
}
