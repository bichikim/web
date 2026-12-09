import type {Task} from '../types'
import type {TaskScope} from './types'

export const createTaskScope = (task: Task): TaskScope => ({
  condition:
    task.completion.kind === 'execution'
      ? task.completion.condition
      : '도입에서 정한 과제의 전체 목표를 충족함. 밝혀야 할 내용과 확인 범위를 도입에서 정함.',
  coverage: 'all-introduced-task-targets',
  rewardsDefineScope: false,
  sharedAcrossChoices: true,
  task: task.id,
})
