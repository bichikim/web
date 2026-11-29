import {CONTEXT_SCALE} from './context-score'
export const MAXIMUM_RESEARCH_LEVEL = CONTEXT_SCALE.maximum
export const MINIMUM_RESEARCH_LEVEL = CONTEXT_SCALE.minimum
export interface ResearchStage {
  readonly level: number
  readonly meaning: string
}
export const RESEARCH_SCALE: readonly ResearchStage[] = [
  {
    level: 0,
    meaning: '미연구. 관련 지식은 아직 확보하지 못했으며 현재 관측과 기본 작업으로 접근함.',
  },
  {level: 2, meaning: '기초 원리와 선행 관측을 정리한 단계.'},
  {level: 4, meaning: '기본 검증 절차를 반복해서 수행할 수 있는 단계.'},
  {level: 6, meaning: '축적된 방법을 익숙한 조건에서 안정적으로 적용하는 단계.'},
  {
    level: 8,
    meaning: '고도 응용 단계. 조건 차이와 복합 징후를 비교하고 검증하는 데 연구를 활용함.',
  },
  {
    level: 10,
    meaning:
      '해당 분야의 연구 상한. 낯선 변형에도 가설을 세워 검증할 수 있으나 미지의 사실과 실패 가능성은 남음.',
  },
]
