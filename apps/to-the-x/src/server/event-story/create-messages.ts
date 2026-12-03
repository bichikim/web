import type {NarrationInput} from '../../experiments/event-composition/types'
import type {StoryMessage} from './types'
import {PLAYER_INSTRUCTIONS} from './player-instructions'
import {CHOICE_CRITERIA} from './choice-criteria'
import {NARRATION_STYLE} from './narration-style'
import {MATERIAL_CRITERIA, OBSERVATION_ACCESS} from './material-criteria'
import {NARRATION_REFERENCE} from './narration-reference'
const INSTRUCTION = [
  '지속 가능한 생존을 찾는 우주 게임의 사건을 한국어로 쓴다. 플레이어 대신 행동을 선택하지 않는다. 제목·본문·선택문에는 한자나 일본어를 섞지 않으며 AI 같은 약어는 사용할 수 있다.',
  PLAYER_INSTRUCTIONS,
  ...MATERIAL_CRITERIA,
  ...NARRATION_STYLE.title,
  ...NARRATION_STYLE.body,
  NARRATION_REFERENCE,
  '장소·등장 주체·공개 사실을 유지하고 actor가 null이면 새로운 조우 대상을 추가하지 않는다. 도입에서는 아직 고르지 않은 행동이나 숨은 결말을 먼저 실행·공개하지 않는다.',
  'choices에는 choiceRules.minimumActions개 이상, actionIds 개수 이하의 행동과 마지막의 ignore 하나를 둔다. ' +
    '최대 수는 상한이며 채울 목표가 아니다. 행동 하나만 있어도 충분하고, 비슷한 선택을 늘리기보다 거기서 끝낸다.',
  '행동 ID는 actionIds에서 중복 없이 고른다. frames는 판단의 후보이므로 모두 쓸 의무는 없다. 해당 ID를 쓰면 priority를 ' +
    '구체적인 대응으로 표현하고, commitment가 있으면 선택문을 그 문장 그대로 시작한다.',
  ...CHOICE_CRITERIA,
  '각 행동은 같은 과제를 수행한다. 실행 과제는 completion의 실제 완료를 목표로 하며, 지식 과제는 판단 기준을 고른다. 과제를 다른 작업으로 바꾸거나 허용되지 않은 성과를 약속하지 않는다.',
  '수치·비용·기한·작업량·확률은 엔진에서 표시하므로 본문이나 선택문에 덧붙이지 않는다.',
  '반환 형식은 title·story·choices가 있는 JSON 하나다. 각 선택은 id·text만 가지며 ignore는 이번 사건에 개입하지 않는 선택이다. 별도 이동·작업·성향 점수를 추가하지 않는다.',
].join('\n')
export const createMessages = (input: NarrationInput): readonly StoryMessage[] => [
  {content: INSTRUCTION, role: 'system'},
  {
    content: JSON.stringify({
      ...input,
      observationAccess: OBSERVATION_ACCESS,
      workingRecords: input.facts,
    }),
    role: 'user',
  },
]
