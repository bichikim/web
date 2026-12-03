/** @vitest-environment node */
import {
  storyChoices,
  storyEndings,
} from '../../../experiments/event-composition/__tests__/story-fixtures'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {applyOutcomeEffects} from '../../../game/events/apply-outcome-effects'
import type {OutcomeEffects} from '../../../game/events/effect-contract'
import {prepareOutcomeEffects} from '../prepare-outcome-effects'
import {requestProvider} from '../request-provider'
import {composeEvent} from '../../../experiments/event-composition/compose'
import {randomDraft} from '../../../experiments/event-composition/random-draft'
import {
  EFFECT_CAUSE,
  EFFECT_FLOW,
  EFFECT_INCIDENT,
  EFFECT_PLANS,
  effectSelection,
} from '../../../experiments/event-composition/__tests__/effect-fixtures'
import type {SituationStory} from '../../../experiments/event-composition/story-contract'

vi.mock('../request-provider', () => ({requestProvider: vi.fn()}))
const composition = composeEvent({...randomDraft(731), failure: true, partial: true})
if (!composition.ok) {
  throw new Error('Invalid fixture')
}
const provider = {kind: 'ollama', model: 'test', url: 'http://127.0.0.1:11434/api/chat'} as const
const situation: SituationStory = {
  choices: storyChoices('조사한다.', '무시한다.'),
  story: '기록을 발견했다.',
  title: '신호',
}
afterEach(() => vi.clearAllMocks())
describe('prepareOutcomeEffects', () => {
  it.each([undefined, ''])(
    'should reject loss without an incident without requesting a correction: %j',
    async (incident) => {
      const selection = effectSelection(EFFECT_PLANS)
      vi.mocked(requestProvider).mockResolvedValue({
        ok: true,
        text: JSON.stringify({
          outcomes: {
            ...selection.outcomes,
            'resolve-1': {
              ...selection.outcomes['resolve-1'],
              failure: {
                ...selection.outcomes['resolve-1'].failure,
                loss: {
                  cause: EFFECT_CAUSE,
                  delta: -1,
                  ...(incident === undefined ? {} : {incident}),
                  kind: 'quantity',
                  target: 'stock:food',
                },
              },
            },
          },
        }),
      })
      expect(
        await prepareOutcomeEffects(composition, situation, provider, {
          signal: new AbortController().signal,
        }),
      ).toEqual({code: 'output', ok: false})
      expect(requestProvider).toHaveBeenCalledOnce()
    },
  )

  it('should preserve the incident chain without treating narrative metadata as an extra deduction', async () => {
    const selection = effectSelection(EFFECT_PLANS)
    const failure = {
      ...selection.outcomes['resolve-1'].failure,
      loss: {
        cause: '  연결이 움직이며 적재 식량을 훼손했다.  ',
        delta: -1,
        incident: '  점검 중 충돌한 제어 명령이 연결을 갑자기 움직였다.  ',
        kind: 'quantity',
        target: 'stock:food',
      },
    }
    vi.mocked(requestProvider).mockResolvedValue({
      ok: true,
      text: JSON.stringify({
        outcomes: {
          ...selection.outcomes,
          'resolve-1': {...selection.outcomes['resolve-1'], failure},
        },
      }),
    })
    const result = await prepareOutcomeEffects(composition, situation, provider, {
      signal: new AbortController().signal,
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      const plan = result.effects.find(
        (entry) => entry.choiceId === 'resolve-1' && entry.kind === 'failure',
      )
      expect(plan?.effects).toEqual([{delta: -1, kind: 'quantity', target: 'stock:food'}])
      expect(plan?.flow?.impacts).toEqual([
        {
          cause: failure.loss.cause,
          incident: failure.loss.incident,
          target: 'stock:food',
        },
      ])
      expect(result.context.world.applied).toEqual([])
    }
    expect(requestProvider).toHaveBeenCalledOnce()
  })

  it('should retain the planned development and result under the selected action for each branch', async () => {
    const selection = effectSelection(EFFECT_PLANS)
    selection.outcomes['resolve-1'].success.flow = {
      attempt: '  기존 기준을 유지하며 관측을 비교했다.  ',
      change: '기존 기준으로 비교한 관측의 차이가 드러났다.',
    }
    selection.outcomes['resolve-2'].failure.flow = {
      attempt: '  다른 기준으로 관측을 비교하는 작업을 수행했다.  ',
      change: '다른 기준으로 비교했지만 자료가 맞물리지 않았다.',
    }
    vi.mocked(requestProvider).mockResolvedValue({ok: true, text: JSON.stringify(selection)})
    const result = await prepareOutcomeEffects(composition, situation, provider, {
      signal: new AbortController().signal,
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(
        result.effects.find((plan) => plan.choiceId === 'resolve-1' && plan.kind === 'success')
          ?.flow,
      ).toEqual({
        action: situation.choices[0].text,
        ...selection.outcomes['resolve-1'].success.flow,
        impacts: [{cause: EFFECT_CAUSE, target: 'stock:metal'}],
      })
      expect(
        result.effects.find((plan) => plan.choiceId === 'resolve-2' && plan.kind === 'failure')
          ?.flow,
      ).toEqual({
        action: situation.choices[1].text,
        ...selection.outcomes['resolve-2'].failure.flow,
        impacts: [{cause: EFFECT_CAUSE, incident: EFFECT_INCIDENT, target: 'stock:food'}],
      })
      expect(result.context.world.applied).toEqual([])
    }
    expect(requestProvider).toHaveBeenCalledOnce()
  })

  it.each([
    undefined,
    {change: ''},
    {change: '현장이 반응했지만 목표에 도달하지 못했다.'},
    {attempt: '', change: '현장이 반응했지만 목표에 도달하지 못했다.'},
    {change: '상황이 바뀌었다.', result: '자유롭게 쓴 두 번째 결과다.'},
  ])(
    'should reject a missing or incomplete causal plan without a correction request: %j',
    async (flow) => {
      const selection = effectSelection(EFFECT_PLANS)
      vi.mocked(requestProvider).mockResolvedValue({
        ok: true,
        text: JSON.stringify({
          outcomes: {
            ...selection.outcomes,
            'resolve-1': {
              ...selection.outcomes['resolve-1'],
              failure: {...selection.outcomes['resolve-1'].failure, flow},
            },
          },
        }),
      })
      expect(
        await prepareOutcomeEffects(composition, situation, provider, {
          signal: new AbortController().signal,
        }),
      ).toEqual({code: 'output', ok: false})
      expect(requestProvider).toHaveBeenCalledOnce()
    },
  )

  it.each([undefined, ''])(
    'should reject a selected effect without its causal link: %j',
    async (cause) => {
      const selection = effectSelection(EFFECT_PLANS)
      const invalid = {
        outcomes: {
          ...selection.outcomes,
          'resolve-1': {
            ...selection.outcomes['resolve-1'],
            success: {
              ...selection.outcomes['resolve-1'].success,
              gain: {cause, delta: 1, kind: 'quantity', target: 'stock:metal'},
            },
          },
        },
      }
      vi.mocked(requestProvider).mockResolvedValue({ok: true, text: JSON.stringify(invalid)})
      expect(
        await prepareOutcomeEffects(composition, situation, provider, {
          signal: new AbortController().signal,
        }),
      ).toEqual({code: 'output', ok: false})
      expect(requestProvider).toHaveBeenCalledOnce()
    },
  )

  it('should reject an unexposed information loss without requesting corrected effects', async () => {
    const selection = effectSelection(EFFECT_PLANS)
    vi.mocked(requestProvider).mockResolvedValue({
      ok: true,
      text: JSON.stringify({
        outcomes: {
          ...selection.outcomes,
          'resolve-1': {
            ...selection.outcomes['resolve-1'],
            failure: {
              flow: EFFECT_FLOW,
              gain: null,
              loss: {
                cause: EFFECT_CAUSE,
                incident: EFFECT_INCIDENT,
                kind: 'information',
                target: 'information:known',
                value: null,
              },
            },
          },
        },
      }),
    })
    expect(
      await prepareOutcomeEffects(composition, situation, provider, {
        signal: new AbortController().signal,
      }),
    ).toEqual({code: 'output', ok: false})
    expect(requestProvider).toHaveBeenCalledOnce()
  })

  it.each([
    {delta: 20, kind: 'quantity', target: 'stock:metal'},
    {delta: 1, kind: 'quantity', target: 'resolution:repair'},
  ])(
    'should reserve completion value and prevent the model from proposing it twice: %j',
    async (gain) => {
      const composition = composeEvent({
        deadline: 6,
        failure: false,
        minimumTurns: 2,
        partial: false,
        place: 'orbit',
        preset: 'automation',
        rate: 10,
        seed: 1013045428,
        task: 'repair',
        trigger: 'operation',
        workload: 30,
      })
      if (!composition.ok) {
        throw new Error('Invalid fixture')
      }
      const outcome = {
        success: {flow: EFFECT_FLOW, gain: {...gain, cause: EFFECT_CAUSE}, loss: null},
      }
      vi.mocked(requestProvider).mockResolvedValue({
        ok: true,
        text: JSON.stringify({outcomes: {'resolve-1': outcome, 'resolve-2': outcome}}),
      })
      expect(
        await prepareOutcomeEffects(composition, situation, provider, {
          signal: new AbortController().signal,
        }),
      ).toEqual({code: 'output', ok: false})
    },
  )
  it.each([
    {place: 'icy', preset: 'rescue', task: 'rescue', trigger: 'exploration'},
    {place: 'orbit', preset: 'automation', task: 'repair', trigger: 'operation'},
    {place: 'icy', preset: 'promise', task: 'transport', trigger: 'exploration'},
    {place: 'icy', preset: 'imbalance', task: 'containment', trigger: 'operation'},
  ] as const)(
    'should complete $task on success and partial even without an extra reward',
    async (selection) => {
      const composition = composeEvent({
        deadline: 6,
        failure: true,
        minimumTurns: 2,
        partial: true,
        rate: 10,
        seed: 3966195708,
        workload: 30,
        ...selection,
      })
      if (!composition.ok) {
        throw new Error('Invalid fixture')
      }
      const outcomes = {
        failure: {flow: EFFECT_FLOW, gain: null, loss: null},
        partial: {
          flow: EFFECT_FLOW,
          gain: null,
          loss: {
            cause: EFFECT_CAUSE,
            delta: -1,
            incident: EFFECT_INCIDENT,
            kind: 'quantity',
            target: 'stock:food',
          },
        },
        success: {flow: EFFECT_FLOW, gain: null, loss: null},
      }
      vi.mocked(requestProvider).mockResolvedValue({
        ok: true,
        text: JSON.stringify({outcomes: {'resolve-1': outcomes, 'resolve-2': outcomes}}),
      })
      const result = await prepareOutcomeEffects(composition, situation, provider, {
        signal: new AbortController().signal,
      })
      expect(result.ok).toBe(true)
      if (!result.ok) {
        throw new Error('Expected effects')
      }
      for (const plan of result.effects) {
        const applied = applyOutcomeEffects({context: result.context, ...plan, resolution: 'test'})
        expect(applied.ok).toBe(true)
        if (!applied.ok) {
          throw new Error('Expected application')
        }
        expect(
          applied.context.world.quantities.find(
            (target) => target.id === `resolution:${selection.task}`,
          )?.value,
        ).toBe(plan.kind === 'failure' ? 0 : 1)
      }
    },
  )
  it('should reject effects for an unknown action before outcome prose', async () => {
    const selection = effectSelection(EFFECT_PLANS)
    vi.mocked(requestProvider).mockResolvedValue({
      ok: true,
      text: JSON.stringify({
        outcomes: {...selection.outcomes, intruder: selection.outcomes['resolve-1']},
      }),
    })
    expect(
      await prepareOutcomeEffects(composition, situation, provider, {
        signal: new AbortController().signal,
      }),
    ).toEqual({code: 'output', ok: false})
  })
  it.each(['봉쇄한 구간의 누락이 줄어들었다.', '새로운 정보が 드러났다.'])(
    'should reject an invented information value without another provider request: %s',
    async (value) => {
      const plans = EFFECT_PLANS.map((plan) =>
        plan.kind === 'success'
          ? {...plan, effects: [{kind: 'information' as const, target: 'information:new', value}]}
          : plan,
      )
      vi.mocked(requestProvider).mockResolvedValue({
        ok: true,
        text: JSON.stringify(effectSelection(plans)),
      })
      expect(
        await prepareOutcomeEffects(composition, situation, provider, {
          signal: new AbortController().signal,
        }),
      ).toEqual({code: 'output', ok: false})
      expect(requestProvider).toHaveBeenCalledOnce()
    },
  )
  it('should preserve separate facts and effects for each action', async () => {
    vi.mocked(requestProvider).mockResolvedValue({
      ok: true,
      text: JSON.stringify({
        outcomes: {
          'resolve-1': effectSelection(EFFECT_PLANS).outcomes['resolve-1'],
          'resolve-2': effectSelection(
            EFFECT_PLANS.map((plan) =>
              plan.kind === 'success'
                ? {
                    ...plan,
                    effects: [
                      {
                        kind: 'information' as const,
                        target: 'information:new',
                        value: composition.event.hiddenFact,
                      },
                    ],
                  }
                : plan,
            ),
          ).outcomes['resolve-2'],
        },
      }),
    })
    const result = await prepareOutcomeEffects(composition, situation, provider, {
      signal: new AbortController().signal,
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(
        result.effects.find((plan) => plan.choiceId === 'resolve-1' && plan.kind === 'success')
          ?.effects,
      ).toEqual(EFFECT_PLANS[0].effects)
      expect(
        result.effects.find((plan) => plan.choiceId === 'resolve-2' && plan.kind === 'success')
          ?.effects,
      ).toEqual([
        {
          kind: 'information',
          target: 'information:new',
          value: composition.event.hiddenFact,
        },
      ])
    }
  })
  it('should provide bounded world targets and validate all outcomes without applying any', async () => {
    vi.mocked(requestProvider).mockResolvedValue({
      ok: true,
      text: JSON.stringify(effectSelection(EFFECT_PLANS)),
    })
    const result = await prepareOutcomeEffects(composition, situation, provider, {
      signal: new AbortController().signal,
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.effects).toEqual(
        ['resolve-1', 'resolve-2'].flatMap((choiceId) =>
          EFFECT_PLANS.map((plan) => ({
            ...plan,
            choiceId,
            flow: {
              action: situation.choices.find((choice) => choice.id === choiceId)!.text,
              ...EFFECT_FLOW,
              impacts: plan.effects.map((effect) => ({
                cause: EFFECT_CAUSE,
                ...((effect.kind === 'quantity' ? effect.delta < 0 : effect.value === null)
                  ? {incident: EFFECT_INCIDENT}
                  : {}),
                target: effect.target,
              })),
            },
          })),
        ),
      )
      expect(result.context.world.applied).toEqual([])
      expect(
        result.context.world.quantities.find((target) => target.id === 'stock:metal')?.value,
      ).toBe(80)
    }
    const [, messages, , output] = vi.mocked(requestProvider).mock.calls[0]
    expect(output).toMatchObject({phase: 'effects'})
    const format = typeof output === 'object' ? output.schema : null
    expect(JSON.parse(messages[1].content)).toHaveProperty('context.limits')
    expect(JSON.parse(messages[1].content).informationChoices).toEqual([
      composition.event.hiddenFact,
    ])
    expect(format).toMatchObject({
      properties: {
        outcomes: {
          properties: {
            'resolve-1': {
              properties: {
                failure: {properties: {gain: {type: 'null'}}},
                success: {
                  properties: {
                    gain: {
                      anyOf: expect.arrayContaining([
                        expect.objectContaining({
                          properties: expect.objectContaining({
                            value: {enum: [composition.event.hiddenFact], type: 'string'},
                          }),
                        }),
                      ]),
                    },
                    loss: {type: 'null'},
                  },
                },
              },
              required: ['success', 'partial', 'failure'],
            },
          },
          required: ['resolve-1', 'resolve-2'],
        },
      },
    })
  })
  it.each([
    {outcomes: [EFFECT_PLANS[0]]},
    {outcomes: [EFFECT_PLANS[0], EFFECT_PLANS[0], EFFECT_PLANS[2]]},
    {
      outcomes: [
        {effects: [{delta: 1, kind: 'quantity', target: 'relationship'}], kind: 'success'},
        ...EFFECT_PLANS.slice(1),
      ],
    },
    {
      outcomes: [
        {effects: [{delta: 99999, kind: 'quantity', target: 'stock:metal'}], kind: 'success'},
        ...EFFECT_PLANS.slice(1),
      ],
    },
    {
      outcomes: [
        {effects: [{delta: -1, kind: 'quantity', target: 'stock:metal'}], kind: 'success'},
        ...EFFECT_PLANS.slice(1),
      ],
    },
  ] satisfies {outcomes: OutcomeEffects[]}[])(
    'should reject unapproved, missing, duplicated or out-of-range plans: %j',
    async (payload) => {
      vi.mocked(requestProvider).mockResolvedValue({
        ok: true,
        text: JSON.stringify(effectSelection(payload.outcomes)),
      })
      expect(
        await prepareOutcomeEffects(composition, situation, provider, {
          signal: new AbortController().signal,
        }),
      ).toEqual({code: 'output', ok: false})
    },
  )
})
