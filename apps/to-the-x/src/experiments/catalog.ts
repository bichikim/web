export const EXPERIMENTS = [
  {href: '#/experiments/event-composition', id: 'event-composition', name: '이벤트 조합'},
  {href: '#/experiments/story-structure', id: 'story-structure', name: '절차적 이야기 구조'},
  {href: '#/experiments/design-system', id: 'design-system', name: 'UI 디자인 시스템'},
] as const
export type ExperimentId = (typeof EXPERIMENTS)[number]['id']
