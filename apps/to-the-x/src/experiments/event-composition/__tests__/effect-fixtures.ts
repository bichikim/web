import {composeEvent} from '../compose'
import {createEffectContext} from '../create-effect-context'
import {randomDraft} from '../random-draft'
import type {OutcomeEffects} from '../../../game/events/effect-contract'

const SEED = 731
const composition = composeEvent(randomDraft(SEED))
if (!composition.ok) {
  throw new Error('Invalid fixture')
}
export const EFFECT_CONTEXT = createEffectContext(composition.event)
export const EFFECT_FLOW = {
  attempt: '선택한 기준을 유지하며 작업을 수행했다.',
  change: '선택한 기준에 따라 작업 중 상황이 달라졌다.',
}
export const EFFECT_CAUSE = '작업 과정에서 해당 효과가 생겼다.'
export const EFFECT_INCIDENT = '작업 중 제어가 충돌해 취급 중인 대상이 손상됐다.'
export const EFFECT_PLANS: readonly OutcomeEffects[] = [
  {effects: [{delta: 1, kind: 'quantity', target: 'stock:metal'}], kind: 'success'},
  {
    effects: [
      {delta: 1, kind: 'quantity', target: 'stock:metal'},
      {delta: -1, kind: 'quantity', target: 'stock:food'},
    ],
    kind: 'partial',
  },
  {effects: [{delta: -1, kind: 'quantity', target: 'stock:food'}], kind: 'failure'},
]
export const effectSelection = (plans: readonly OutcomeEffects[]) => ({
  outcomes: Object.fromEntries(
    ['resolve-1', 'resolve-2'].map((choiceId) => [
      choiceId,
      Object.fromEntries(
        plans.map((plan) => {
          const gain = plan.effects.find((effect) =>
            effect.kind === 'quantity' ? effect.delta > 0 : effect.value !== null,
          )
          const loss = plan.effects.find((effect) =>
            effect.kind === 'quantity' ? effect.delta < 0 : effect.value === null,
          )
          return [
            plan.kind,
            {
              flow: EFFECT_FLOW,
              gain: gain === undefined ? null : {...gain, cause: EFFECT_CAUSE},
              loss:
                loss === undefined
                  ? null
                  : {...loss, cause: EFFECT_CAUSE, incident: EFFECT_INCIDENT},
            },
          ]
        }),
      ),
    ]),
  ),
})
