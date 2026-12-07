/** @vitest-environment node */
import {afterEach, describe, expect, it, vi} from 'vitest'
import {composeEvent} from '../../../experiments/event-composition/compose'
import {randomDraft} from '../../../experiments/event-composition/random-draft'
import {
  EFFECT_CONTEXT,
  EFFECT_PLANS,
} from '../../../experiments/event-composition/__tests__/effect-fixtures'
import {generateNarration} from '../generate-narration'
import {generateOutcomes} from '../generate-outcomes'
import type {ChoiceEffects} from '../types'
vi.mock('../generate-narration', () => ({generateNarration: vi.fn()}))
const composition = composeEvent({...randomDraft(731), failure: true, partial: false})
if (!composition.ok) {
  throw new Error('Invalid fixture')
}
const situation = {
  choices: [
    {id: 'resolve-1' as const, text: '기준을 유지한다.'},
    {id: 'resolve-2' as const, text: '기준을 바꾼다.'},
    {id: 'ignore' as const, text: '무시한다.'},
  ],
  story: '서로 다른 흔적을 관측했다.',
  title: '흔적',
}
const effects: readonly ChoiceEffects[] = ['resolve-1', 'resolve-2'].flatMap((choiceId) => [
  {
    choiceId,
    effects: [
      {
        kind: 'information' as const,
        target: 'information:new',
        value:
          choiceId === 'resolve-1'
            ? '지성이 있는 발신자의 말이 아니다.'
            : '서로 다른 시점의 환경 흔적이다.',
      },
    ],
    kind: 'success' as const,
  },
  {choiceId, effects: [], kind: 'failure' as const},
])
const options = {
  composition,
  context: EFFECT_CONTEXT,
  effects,
  provider: {kind: 'ollama' as const, model: 'test', url: 'http://localhost/test'},
  signal: new AbortController().signal,
  situation,
}
afterEach(() => vi.clearAllMocks())
describe('generateOutcomes', () => {
  it('should reject a causal plan attached to a different action before requesting prose', async () => {
    const plans = effects.map((plan) => ({
      ...plan,
      flow: {
        action: '등록된 선택과 다른 대응이다.',
        attempt: '다른 대응을 실행했다.',
        change: '상황이 달라졌다.',
        impacts: [],
      },
    }))
    expect(await generateOutcomes({...options, effects: plans})).toEqual({
      code: 'output',
      ok: false,
    })
    expect(generateNarration).not.toHaveBeenCalled()
  })

  it('should not send another branch after cancellation', async () => {
    const controller = new AbortController()
    vi.mocked(generateNarration).mockImplementation(async (request) => {
      const plan = JSON.parse(request.messages[1].content).outcomes[0]
      controller.abort()
      return {
        data: {outcomes: {[plan.choiceId]: {[plan.kind]: {story: '확인했다.', title: '흔적'}}}},
        ok: true,
      }
    })
    expect(await generateOutcomes({...options, signal: controller.signal})).toEqual({
      code: 'cancelled',
      ok: false,
    })
    expect(generateNarration).toHaveBeenCalledOnce()
  })
  it('should cover four actions and all three result kinds without combining their evidence', async () => {
    const composed = composeEvent({...randomDraft(731), failure: true, partial: true})
    if (!composed.ok) {
      throw new Error('Invalid fixture')
    }
    const choices = [
      ...situation.choices.slice(0, 2),
      {id: 'resolve-3' as const, text: '분리한다.'},
      {id: 'resolve-4' as const, text: '묶는다.'},
      situation.choices[2],
    ]
    const plans = choices
      .filter((choice) => choice.id !== 'ignore')
      .flatMap((choice) =>
        (['success', 'partial', 'failure'] as const).map((kind) => ({
          choiceId: choice.id,
          effects: EFFECT_PLANS.find((plan) => plan.kind === kind)!.effects,
          kind,
        })),
      )
    vi.mocked(generateNarration).mockImplementation(async (request) => {
      const input = JSON.parse(request.messages[1].content)
      expect(input.outcomes).toHaveLength(1)
      const plan = input.outcomes[0]
      return {
        data: {outcomes: {[plan.choiceId]: {[plan.kind]: {story: '확인했다.', title: '흔적'}}}},
        ok: true,
      }
    })
    const result = await generateOutcomes({
      ...options,
      composition: composed,
      effects: plans,
      situation: {...situation, choices},
    })
    expect(result.ok && result.data).toHaveLength(12)
    expect(generateNarration).toHaveBeenCalledTimes(12)
  })
  it('should isolate every original outcome from other branches while retaining its effects', async () => {
    vi.mocked(generateNarration).mockImplementation(async (request) => {
      const input = JSON.parse(request.messages[1].content)
      const plan = input.outcomes[0]
      expect(input.outcomes).toHaveLength(1)
      expect(input.ledger).toHaveLength(1)
      expect(input.ledger[0]).toMatchObject({choiceId: plan.choiceId, kind: plan.kind})
      if (plan.kind === 'failure' || plan.choiceId === 'resolve-2') {
        expect(JSON.stringify(input)).not.toContain('지성이 있는 발신자의 말이 아니다.')
      }
      return {
        data: {
          outcomes: {
            [plan.choiceId]: {[plan.kind]: {story: '허용된 흔적을 확인했다.', title: '흔적'}},
          },
        },
        ok: true,
      }
    })
    const result = await generateOutcomes(options)
    expect(result).toEqual({
      data: effects.map((plan) => ({...plan, story: '허용된 흔적을 확인했다.', title: '흔적'})),
      ok: true,
    })
    expect(generateNarration).toHaveBeenCalledTimes(4)
  })
  it('should stop at the first rejected branch instead of returning partial endings', async () => {
    vi.mocked(generateNarration).mockResolvedValue({code: 'output', ok: false})
    expect(await generateOutcomes(options)).toEqual({code: 'output', ok: false})
    expect(generateNarration).toHaveBeenCalledOnce()
  })
  it('should reject missing branches before provider work', async () => {
    expect(await generateOutcomes({...options, effects: effects.slice(1)})).toEqual({
      code: 'output',
      ok: false,
    })
    expect(generateNarration).not.toHaveBeenCalled()
  })
})
