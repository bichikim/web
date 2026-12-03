import type {SituationStory} from '../../experiments/event-composition/story-contract'
import type {ValidComposition} from '../../experiments/event-composition/types'
import type {EffectContext} from '../../game/events/effect-contract'
import type {StoryMessage} from './types'
import {EFFECT_ACCOUNTING} from './effect-accounting'

const INSTRUCTION = [
  '너는 사건의 인과관계와 효과를 함께 구성하는 계획기다. 완성된 이야기나 대사 없이 스키마에 맞는 outcomes JSON 하나만 출력한다.',
  '각 선택 ID·활성 결과마다 선택한 방침 → flow.attempt의 실제 시도 → flow.change의 현장 반응 → gain·loss와 completion의 결과를 함께 구성한다. ' +
    '결과를 따로 설명하는 문장은 만들지 않는다. 서로 다른 행동이 같은 사실을 얻을 수 있다.',
  '선택문은 이미 결정된 대응 방침이다. flow.attempt에는 그 방침을 유지하며 실제 수행한 구체적인 행동을 쓰고, flow.change에는 ' +
    '그 행동이 현장에서 일으킨 반응과 목표 달성에 미친 영향을 쓴다. 선택문을 다시 쓰거나 상태 수치만 보고하지 않는다.',
  '실패하는 것은 그 행동으로 이루려던 과제의 목표다. 실패 분기도 선택한 방침대로 시도한 뒤 현장의 반응 때문에 목표에 도달하지 ' +
    '못하는 흐름이어야 한다. 방침 자체를 결정하지 못했거나 반대 방침으로 바꿨다는 전개로 실패를 대신하지 않는다. ' +
    '실행·교섭의 성립과 플레이어가 택한 대응은 구분한다.',
  'accounting이 이 출력의 범위다. 일반 작업 비용은 outcomes 밖의 작업 비용 체계에서 다루며 이 요청에서 계산하거나 차감하지 않는다. ' +
    'gain은 추가 이득, loss는 정상 작업 비용과 별개인 추가 사고 피해다.',
  'gain.cause는 시도와 현장 반응에서 이득을 얻는 경위다. loss.incident는 같은 시도 중 정상 작업에서 벗어난 구체적인 사고이며, ' +
    'loss.cause는 그 사고가 선택한 대상의 손상·유실로 이어진 경위다. 시도 → 현장 반응 → 사고 → 실제 피해가 연결돼야 한다.',
  '현재 장소·공개 사실·등록된 기능 안에서 일반적인 작업 경위는 구체화할 수 있다. 공개되지 않은 새 사실은 그 분기의 정보 gain이 ' +
    '선택한 문장만 결과에 사용한다. 새 대상·능력·별도 사건이나 허용되지 않은 상태 변화를 만들어 연결을 메우지 않는다.',
  '대상·수량·잔량·용량·단위 가치는 context를 따른다. quantity.delta는 0이 아닌 정수이며 변경 후 값은 0부터 maximum 사이다. ' +
    '효과 가치 합은 gain·loss 한도 안에 두고 손실로 보상 한도를 늘리지 않는다.',
  'gain과 loss는 서로 다른 target을 사용한다. 정보 발견은 informationChoices의 문장 하나를 그대로 고르며 정보 손실은 현재 기록의 실제 삭제·손상·유실인 null이다.',
  'completion.condition은 과제 전체의 완료 기준이다. 성공·중간의 flow.change에는 그 대상·범위를 충족한 결과를, 실패에는 일부 ' +
    '진전이 있더라도 아직 충족하지 못한 대상·범위를 분명히 쓴다. 실행 과제는 엔진이 성공·중간에 실제 완료 효과를 추가하므로 ' +
    '해결 가치 1을 gain 한도에 남기고 같은 효과를 다시 제안하지 않는다. 추가 보상이 필요 없으면 gain은 null이어도 된다.',
  'success는 이득과 loss:null, partial은 이득과 손실, failure는 gain:null과 선택적인 손실이다. 실행 과제의 완료도 이득이며 중간 결과는 미완료를 뜻하지 않는다.',
  '손실은 선택한 대응과 공개된 위험에서 이어질 수 있는 사고 피해로 고른다. 정상적인 작업 수행 자체가 사고는 아니다. ' +
    '중간 결과의 손실 칸을 채우려고 작업 비용을 사고로 이름만 바꾸거나 무관한 사고를 붙이지 않는다. ' +
    '실패에 자연스러운 추가 피해가 없으면 loss:null로 둔다.',
  '정보 손실은 lossRisk가 등록된 기록에서 그 위험과 선택한 작업이 실제 훼손·유실로 이어질 때만 고른다. 미확인·해석 차이·새 정보 ' +
    '획득이나 화면 정리는 삭제가 아니다. 중간 결과의 손실 칸을 채우려고 정보 삭제를 기본값으로 쓰지 않는다.',
  '효과 대상의 위치·종류·수량·변경 단위는 context를 따른다. 등록되지 않은 대상·관계·계약·희귀 자원은 추가하지 않는다.',
  'player 점수는 player.scale의 맥락이고 연구 확률은 research.effective에 이미 반영돼 있다. 실제 수량이나 성공률로 다시 ' +
    '계산하지 않는다. 상태의 소유 주체·위치와 아티팩트의 등록 기능을 유지한다.',
  'workingRecords가 관측 근거이며 frames와 선택문은 대응 방침이다. 제목·선택의 가정을 새 사실로 쓰지 않는다. 새 정보와 실제 과제 ' +
    '완료는 별개다. completion이 보장하지 않는 부가 성과에는 별도의 허용 효과가 필요하다.',
].join('\n')
export const createEffectMessages = (
  composition: ValidComposition,
  situation: SituationStory,
  context: EffectContext,
): readonly StoryMessage[] => [
  {content: INSTRUCTION, role: 'system'},
  {
    content: JSON.stringify({
      accounting: EFFECT_ACCOUNTING,
      artifacts: composition.event.artifacts,
      completion: composition.event.task.completion,
      context,
      frames: composition.narration.choiceRules.frames.filter((frame) =>
        situation.choices.some((choice) => choice.id === frame.id),
      ),
      hiddenFact: composition.event.hiddenFact,
      informationChoices: [composition.event.hiddenFact],
      location: composition.narration.location,
      narrativeContext: composition.narration.narrativeContext,
      outcomes: composition.event.outcomes
        .filter((outcome) => outcome.kind !== 'closed')
        .map((outcome) => ({chance: outcome.chance, kind: outcome.kind})),
      place: composition.narration.place,
      player: composition.event.player,
      research: composition.event.research,
      situation: {choices: situation.choices, title: situation.title},
      task: composition.event.task.name,
      workingRecords: composition.narration.facts,
    }),
    role: 'user',
  },
]
