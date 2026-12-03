import {INFORMATION_CRITERIA} from './information-criteria'
import {NARRATION_STYLE} from './narration-style'
import {MATERIAL_CRITERIA, OBSERVATION_ACCESS} from './material-criteria'
import type {SituationStory} from '../../experiments/event-composition/story-contract'
import type {ValidComposition} from '../../experiments/event-composition/types'
import type {ChoiceEffects, StoryMessage} from './types'
import type {EffectContext} from '../../game/events/effect-contract'
import {PLAYER_INSTRUCTIONS} from './player-instructions'
import {createOutcomeLedger} from '../../game/events/outcome-ledger'
import {EFFECT_ACCOUNTING} from './effect-accounting'
import {NARRATION_REFERENCE} from './narration-reference'
const INSTRUCTION = [
  '우주 게임에서 선택한 행동의 결과를 한국어로 쓴다. 이번 outcomes에 지정된 선택 ID·결과 종류만 작성하고, 제목·본문에 한자나 일본어를 섞지 않는다. AI 같은 약어는 사용할 수 있다.',
  ...INFORMATION_CRITERIA,
  ...MATERIAL_CRITERIA,
  PLAYER_INSTRUCTIONS,
  ...NARRATION_STYLE.title,
  ...NARRATION_STYLE.body,
  ...NARRATION_STYLE.ending,
  NARRATION_REFERENCE,
  'outcomes.flow의 action은 이미 선택한 방침이며 결과와 무관하게 유지된다. attempt의 실제 시도 → change의 현장 반응 → ' +
    'ledger의 실제 결과를 장면으로 표현한다. 각 flow.impacts의 대상과 cause를 ' +
    '해당 변화에 연결한다. 문장·호흡·일반적인 장면 묘사는 자유롭게 정하되 결과에 맞추려고 다른 원인을 새로 붙이지 않는다.',
  '실패 결말은 선택한 방침대로 시도한 행동이 현장의 반응에 막혀 목표에 이르지 못하는 데서 끝난다. 선택한 판단을 미정으로 되돌리거나 ' +
    '반대 방침으로 바꿔 실패를 설명하지 않는다. 대응 방침과 그 대응으로 얻으려던 과제의 성과를 구분한다.',
  'ledger.changes의 실제 변화와 revealedFacts의 새 정보를 모두 반영한다. 계획은 사건의 흐름이고 수량·해결 상태의 권한은 ledger에 있다. ' +
    '계획을 근거로 없는 효과나 미지 현상의 새 발견을 추가하지 않는다.',
  'resolve는 completion.condition의 대상·범위를 충족한 전체 완료, informationOnly는 새 사실만 얻은 결과다. 일부 성과는 ' +
    'flow.change에서 실제로 확보한 범위만 서술하고, 미완료라면 아직 충족하지 못한 범위 때문에 전체 목표에 이르지 못했음을 연결한다. ' +
    '시도한 일을 달성한 성과로 바꾸거나 입력에 없는 부분 성과를 추가하지 않는다.',
  '중간 결과는 과제 완료와 이득·손실이 함께 남은 결과이며 일부 범위의 진전만을 뜻하지 않는다. 손실을 통상적인 작업 소비로 바꾸지 않는다.',
  'accounting에 따라 일반 작업 비용은 이 결과에서 계산·차감하지 않는다. 손실에는 시도 중의 현장 반응에서 flow.impacts의 ' +
    'incident가 발생하고 cause를 거쳐 ledger의 피해로 이어지는 과정을 표현한다. 사고를 생략한 채 손실 수치만 덧붙이거나 ' +
    '일반 작업 비용으로 바꾸지 않는다. 기존 저장 흐름에 incident가 없으면 cause를 따르며 새 사고를 덧붙이지 않는다.',
  'outcomes 객체 하나를 JSON으로 반환한다. 선택 ID 아래 결과 종류를 키로 두며 각 값은 title과 story만 포함한다.',
].join('\n')
export const createOutcomeMessages = (
  composition: ValidComposition,
  situation: SituationStory,
  context: EffectContext,
  effects: readonly ChoiceEffects[],
): readonly StoryMessage[] => [
  {content: INSTRUCTION, role: 'system'},
  {
    content: JSON.stringify({
      accounting: EFFECT_ACCOUNTING,
      actor: composition.event.actor,
      artifacts: composition.event.artifacts,
      completion: composition.event.task.completion,
      context: {
        ...context,
        world: {
          ...context.world,
          quantities: context.world.quantities.map((quantity) => ({
            ...quantity,
            name: quantity.kind === 'resolution' ? undefined : quantity.name,
          })),
        },
      },
      frames: composition.narration.choiceRules.frames.filter((frame) =>
        effects.some((plan) => plan.choiceId === frame.id),
      ),
      ledger: effects.map((plan) => {
        const [ledger] = createOutcomeLedger(context, [plan])
        return {
          ...ledger,
          changes: ledger.changes.map((change) => ({
            ...change,
            name: change.operation === 'resolve' ? undefined : change.name,
          })),
          choiceId: plan.choiceId,
        }
      }),
      location: composition.narration.location,
      narrativeContext: composition.narration.narrativeContext,
      observationAccess: OBSERVATION_ACCESS,
      outcomes: effects,
      place: composition.narration.place,
      player: composition.event.player,
      research: composition.event.research,
      situation: {
        choices: situation.choices.filter((choice) =>
          effects.some((plan) => plan.choiceId === choice.id),
        ),
        title: situation.title,
      },
      task: composition.event.task.id,
      workingRecords: composition.narration.facts,
    }),
    role: 'user',
  },
]
