/** @vitest-environment node */
import {
  storyChoices,
  storyEndings,
} from '../../../experiments/event-composition/__tests__/story-fixtures'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {generateStory} from '../generate-story'
import {requestProvider} from '../request-provider'
import {composeEvent} from '../../../experiments/event-composition/compose'
import {
  EFFECT_CAUSE,
  EFFECT_CONTEXT,
  EFFECT_FLOW,
  EFFECT_PLANS,
  effectSelection,
} from '../../../experiments/event-composition/__tests__/effect-fixtures'
import {randomDraft} from '../../../experiments/event-composition/random-draft'
import type {StoryMessage} from '../types'
import {
  ACTION_CHOICE_IDS,
  type OutcomeStory,
  storySchema,
} from '../../../experiments/event-composition/story-contract'
import {DEFAULT_PLAYER} from '../../../game/events/player-context'

vi.mock('../request-provider', () => ({requestProvider: vi.fn()}))
const provider = {kind: 'ollama', model: 'test', url: 'http://127.0.0.1:11434/api/chat'} as const
const draft = {...randomDraft(731), failure: false, partial: false}
const endings = storyEndings([
  {kind: 'success' as const, story: '기록을 확보했다.', title: '남겨진 기록'},
])
const story = {
  choices: [
    {id: 'resolve-1', text: '가동을 유지하며 조사한다.'},
    {id: 'resolve-2', text: '가동을 중단하는 쪽으로 조사한다.'},
    {id: 'ignore', text: '무시한다.'},
  ],
  story: '현장에서 기계가 같은 동작을 되풀이하고 있다.',
  title: '남겨진 명령',
}
const outcomeOutput = (
  all: readonly Omit<OutcomeStory, 'effects'>[],
  messages?: readonly StoryMessage[],
) => {
  const plans = messages === undefined ? null : JSON.parse(messages[1].content).outcomes
  const endings =
    plans === null
      ? all
      : all.filter((ending) =>
          plans.some(
            (plan: {choiceId: string; kind: string}) =>
              plan.choiceId === ending.choiceId && plan.kind === ending.kind,
          ),
        )
  return {
    outcomes: Object.fromEntries(
      [...new Set(endings.map((ending) => ending.choiceId))].map((choiceId) => [
        choiceId,
        Object.fromEntries(
          endings
            .filter((ending) => ending.choiceId === choiceId)
            .map((ending) => [ending.kind, {story: ending.story, title: ending.title}]),
        ),
      ]),
    ),
  }
}
afterEach(() => vi.clearAllMocks())
describe('generateStory', () => {
  it.each([1, 3, 4])('should generate only the selected %i action branches', async (count) => {
    const actions = ACTION_CHOICE_IDS.slice(0, count).map((id, index) => ({
      id,
      text: `대응 ${index + 1}로 기록을 조사한다.`,
    }))
    const situation = {...story, choices: [...actions, story.choices[2]]}
    const branch = effectSelection([EFFECT_PLANS[0]]).outcomes['resolve-1']
    const selection = {outcomes: Object.fromEntries(actions.map((action) => [action.id, branch]))}
    const endings = actions.map((action) => ({
      choiceId: action.id,
      kind: 'success' as const,
      story: '기록을 확인했다.',
      title: '확인',
    }))
    vi.mocked(requestProvider).mockImplementation(async (_provider, messages, _signal, phase) => ({
      ok: true,
      text: JSON.stringify(
        (typeof phase === 'string' ? phase : phase?.phase) === 'effects'
          ? selection
          : (typeof phase === 'string' ? phase : phase?.phase) === 'outcomes'
            ? outcomeOutput(endings, messages)
            : situation,
      ),
    }))
    const result = await generateStory(draft, provider, new AbortController().signal)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('Expected story')
    }
    expect(storySchema.parse(result.story)).toEqual(result.story)
    expect(result.story.choices).toEqual(situation.choices)
    expect(result.story.outcomes.map((ending) => ending.choiceId)).toEqual(
      actions.map((action) => action.id),
    )
    expect(requestProvider).toHaveBeenCalledTimes(count + 2)
  })
  it('should attach branch effects and supply scoped ledgers to prose generation', async () => {
    const selection = effectSelection([EFFECT_PLANS[0]])
    selection.outcomes['resolve-2'].success.gain = {
      cause: EFFECT_CAUSE,
      delta: 2,
      kind: 'quantity',
      target: 'stock:metal',
    }
    vi.mocked(requestProvider).mockImplementation(async (_provider, messages, _signal, phase) => ({
      ok: true,
      text: JSON.stringify(
        (typeof phase === 'string' ? phase : phase?.phase) === 'effects'
          ? selection
          : (typeof phase === 'string' ? phase : phase?.phase) === 'outcomes'
            ? outcomeOutput(endings, messages)
            : story,
      ),
    }))
    const result = await generateStory(draft, provider, new AbortController().signal)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('Expected story')
    }
    expect(
      result.story.outcomes.find((outcome) => outcome.choiceId === 'resolve-1')?.effects,
    ).toEqual([{delta: 1, kind: 'quantity', target: 'stock:metal'}])
    expect(
      result.story.outcomes.find((outcome) => outcome.choiceId === 'resolve-2')?.effects,
    ).toEqual([{delta: 2, kind: 'quantity', target: 'stock:metal'}])
    const ledger = vi
      .mocked(requestProvider)
      .mock.calls.slice(2)
      .flatMap((call) => JSON.parse(call[1][1].content).ledger)
    expect(ledger).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          changes: [expect.objectContaining({after: 81})],
          choiceId: 'resolve-1',
        }),
        expect.objectContaining({
          changes: [expect.objectContaining({after: 82})],
          choiceId: 'resolve-2',
        }),
      ]),
    )
  })
  it('should reject invalid choice trait proposals before planning effects', async () => {
    const onDiagnostic = vi.fn()
    const choices = storyChoices()
    const obsolete = {
      ...choices[0],
      traits: [{delta: 4, reason: '보류한 점수', trait: 'curiosity'}],
    }
    const invalid = [obsolete, ...choices.slice(1)]
    vi.mocked(requestProvider).mockResolvedValue({
      ok: true,
      text: JSON.stringify({...story, choices: invalid}),
    })
    expect(
      await generateStory(draft, provider, new AbortController().signal, {
        onDiagnostic,
        player: DEFAULT_PLAYER,
      }),
    ).toEqual({
      code: 'output',
      ok: false,
    })
    expect(requestProvider).toHaveBeenCalledOnce()
    expect(onDiagnostic).toHaveBeenCalledWith({
      details: ['choices.0:unrecognized_keys'],
      phase: 'situation',
      reason: 'schema',
    })
  })
  it('should reject a valid-shaped ending set missing the second action branch', async () => {
    vi.mocked(requestProvider).mockImplementation(async (_provider, _messages, _signal, phase) => ({
      ok: true,
      text: JSON.stringify(
        (typeof phase === 'string' ? phase : phase?.phase) === 'effects'
          ? effectSelection([EFFECT_PLANS[0]])
          : (typeof phase === 'string' ? phase : phase?.phase) === 'outcomes'
            ? outcomeOutput([{...endings[0]}, {...endings[0], kind: 'failure'}])
            : story,
      ),
    }))
    expect(await generateStory(draft, provider, new AbortController().signal)).toEqual({
      code: 'output',
      ok: false,
    })
  })
  it('should reject free-form current notes before contacting a model', async () => {
    const player = {
      ...DEFAULT_PLAYER,
      current: {...DEFAULT_PLAYER.current, notes: ['임의의 추가 설정']},
    }
    expect(await generateStory(draft, provider, new AbortController().signal, {player})).toEqual({
      code: 'input',
      ok: false,
    })
    expect(requestProvider).not.toHaveBeenCalled()
  })
  it('should reject invalid contextual research before contacting a model', async () => {
    expect(
      await generateStory(draft, provider, new AbortController().signal, {
        player: {
          ...DEFAULT_PLAYER,
          current: {...DEFAULT_PLAYER.current, research: {analysis: 99}},
        },
      }),
    ).toEqual({code: 'input', ok: false})
    expect(requestProvider).not.toHaveBeenCalled()
  })
  it('should pass bounded memory, current resources and relevant research to all generation stages', async () => {
    const endings = storyEndings(
      EFFECT_PLANS.map((plan) => ({
        kind: plan.kind,
        story: '기록을 확인했다.',
        title: '결과',
      })),
    )
    vi.mocked(requestProvider).mockImplementation(async (_provider, _messages, _signal, phase) => ({
      ok: true,
      text: JSON.stringify(
        (typeof phase === 'string' ? phase : phase?.phase) === 'effects'
          ? effectSelection(EFFECT_PLANS)
          : (typeof phase === 'string' ? phase : phase?.phase) === 'outcomes'
            ? outcomeOutput(endings, _messages)
            : story,
      ),
    }))
    const input = {
      ...draft,
      failure: true,
      failureChance: 25,
      partial: true,
      partialChance: 25,
      preset: 'machine' as const,
      trigger: 'operation' as const,
    }
    const context = {
      ...DEFAULT_PLAYER,
      artifacts: [{available: true, id: 'ai-support-robot' as const}],
      current: {...DEFAULT_PLAYER.current, energy: 0.12, food: 0.08, research: {analysis: 6}},
    }
    const result = await generateStory(input, provider, new AbortController().signal, {
      player: context,
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.story.research).toMatchObject({bonus: 15, effective: {success: 65}})
      expect(
        result.story.context.world.quantities.find((target) => target.id === 'stock:food')?.value,
      ).toBe(4)
    }
    for (const call of vi.mocked(requestProvider).mock.calls) {
      const input = JSON.parse(call[1][1].content)
      expect(input.player.current).not.toHaveProperty('notes')
      expect(input.player).not.toHaveProperty('traits')
      expect(input.player).not.toHaveProperty('decisions')
      expect(input.artifacts).toEqual([expect.objectContaining({id: 'ai-support-robot'})])
      expect(input.artifacts[0].effects).toEqual([
        '시설 현장의 점검·조작·수리 작업을 보조함.',
        '시설의 이상 징후를 살피고 대응 판단을 보조함.',
      ])
      expect(JSON.parse(call[1][1].content)).toMatchObject({
        narrativeContext: {
          actionFeasibility: 'unassessed',
          conditions: expect.arrayContaining([
            expect.objectContaining({
              band: 'low',
              field: 'energy',
              location: 'mothership',
              owner: 'player',
            }),
          ]),
          participants: {player: {id: 'player', role: 'acting-side'}},
        },
        player: {current: {energy: 0.12, food: 0.08}, scale: {maximum: 10, minimum: 0}},
        research: {bonus: 15},
      })
    }
    const ledger = vi
      .mocked(requestProvider)
      .mock.calls.slice(2)
      .flatMap((call) => JSON.parse(call[1][1].content).ledger)
    expect(ledger.find((entry: {kind: string}) => entry.kind === 'failure')).toMatchObject({
      changes: [
        expect.objectContaining({
          after: 3,
          before: 4,
          operation: 'incident-loss',
          target: 'stock:food',
        }),
      ],
    })
  })
  it('should stop before writing result prose when an effect plan is invalid', async () => {
    vi.mocked(requestProvider).mockImplementation(async (_provider, _messages, _signal, phase) => ({
      ok: true,
      text: JSON.stringify(
        (typeof phase === 'string' ? phase : phase?.phase) === 'effects'
          ? {
              outcomes: {
                success: {gain: {delta: 1, kind: 'quantity', target: 'stock:rare'}, loss: null},
              },
            }
          : story,
      ),
    }))
    expect(await generateStory(draft, provider, new AbortController().signal)).toEqual({
      code: 'output',
      ok: false,
    })
    expect(vi.mocked(requestProvider).mock.calls).toHaveLength(2)
    expect(
      vi
        .mocked(requestProvider)
        .mock.calls.map((call) => (typeof call[3] === 'object' ? call[3].phase : call[3])),
    ).toEqual(['situation', 'effects'])
  })
  it('should reject incompatible place, trigger and task combinations before provider submission', async () => {
    const result = await generateStory(
      {...draft, place: 'gas-giant', preset: 'quiet', task: 'repair', trigger: 'operation'},
      provider,
      new AbortController().signal,
    )
    expect(result).toEqual({code: 'input', ok: false})
    expect(requestProvider).not.toHaveBeenCalled()
  })
  it('should prepare enabled endings without leaking them into the introduction', async () => {
    const enabled = {...draft, failure: true, failureChance: 30, partial: true, partialChance: 20}
    const endings = storyEndings(
      (['success', 'partial', 'failure'] as const).map((kind) => ({
        kind,
        story: `${kind} 본문`,
        title: `${kind} 제목`,
      })),
    )
    vi.mocked(requestProvider).mockImplementation(async (_provider, _messages, _signal, phase) => ({
      ok: true,
      text: JSON.stringify(
        (typeof phase === 'string' ? phase : phase?.phase) === 'effects'
          ? effectSelection(
              EFFECT_PLANS.filter((plan) => endings.some((ending) => ending.kind === plan.kind)),
            )
          : (typeof phase === 'string' ? phase : phase?.phase) === 'outcomes'
            ? outcomeOutput(endings, _messages)
            : story,
      ),
    }))
    const result = await generateStory(enabled, provider, new AbortController().signal)
    expect(result).toMatchObject({ok: true, story: {outcomes: endings}})
    expect(vi.mocked(requestProvider).mock.calls).toHaveLength(8)
    expect(
      vi
        .mocked(requestProvider)
        .mock.calls.map((call) => (typeof call[3] === 'object' ? call[3].phase : call[3])),
    ).toEqual(['situation', 'effects', ...Array.from({length: 6}, () => 'outcomes')])
    const introduction = JSON.parse(vi.mocked(requestProvider).mock.calls[0][1][1].content)
    const planning = JSON.parse(vi.mocked(requestProvider).mock.calls[1][1][1].content)
    const conclusion = JSON.parse(vi.mocked(requestProvider).mock.calls[2][1][1].content)
    expect(introduction).not.toHaveProperty('hiddenFact')
    expect(introduction).not.toHaveProperty('outcomes')
    expect(conclusion).not.toHaveProperty('hiddenFact')
    expect(planning.hiddenFact).toEqual(expect.any(String))
    expect(
      conclusion.ledger.every(
        (entry: {revealedFacts: readonly string[]}) => entry.revealedFacts.length === 0,
      ),
    ).toBe(true)
    expect(planning.outcomes.map((outcome: {chance: number}) => outcome.chance)).toEqual([
      50, 20, 30,
    ])
  })
  it('should reject disabled and duplicate ending types', async () => {
    vi.mocked(requestProvider).mockImplementation(async (_provider, _messages, _signal, phase) => ({
      ok: true,
      text: JSON.stringify(
        (typeof phase === 'string' ? phase : phase?.phase) === 'effects'
          ? effectSelection([EFFECT_PLANS[0]])
          : (typeof phase === 'string' ? phase : phase?.phase) === 'outcomes'
            ? {outcomes: [{kind: 'failure', story: '본문', title: '제목'}]}
            : story,
      ),
    }))
    expect(await generateStory(draft, provider, new AbortController().signal)).toEqual({
      code: 'output',
      ok: false,
    })
  })
  it('should rebuild public narration and keep hidden facts and numerical rules out of model authority', async () => {
    vi.mocked(requestProvider).mockImplementation(async (_provider, _messages, _signal, phase) => ({
      ok: true,
      text: JSON.stringify(
        (typeof phase === 'string' ? phase : phase?.phase) === 'effects'
          ? effectSelection(
              EFFECT_PLANS.filter((plan) => endings.some((ending) => ending.kind === plan.kind)),
            )
          : (typeof phase === 'string' ? phase : phase?.phase) === 'outcomes'
            ? outcomeOutput(endings, _messages)
            : story,
      ),
    }))
    const result = await generateStory(draft, provider, new AbortController().signal)
    expect(result).toEqual({
      model: 'test',
      ok: true,
      story: {
        ...story,
        artifacts: [],
        context: EFFECT_CONTEXT,
        id: expect.any(String),
        outcomes: endings.map((ending) => ({
          ...ending,
          effects: EFFECT_PLANS[0].effects,
          flow: {
            action: story.choices.find((choice) => choice.id === ending.choiceId)!.text,
            ...EFFECT_FLOW,
            impacts: [{cause: EFFECT_CAUSE, target: 'stock:metal'}],
          },
        })),
        player: {current: DEFAULT_PLAYER.current, scale: DEFAULT_PLAYER.scale},
        research: expect.objectContaining({bonus: 0, level: 0}),
      },
    })
    const messages = vi.mocked(requestProvider).mock.calls[0][1]
    const composition = composeEvent(draft)
    expect(composition.ok).toBe(true)
    if (composition.ok) {
      const input = JSON.parse(messages[1].content)
      expect(input).toEqual({
        ...composition.narration,
        observationAccess: {
          content: 'provided-public-information',
          documents: 'explicit-evidence-required',
          operations: ['compare', 'working-record'],
        },
        workingRecords: composition.narration.facts,
      })
      expect(JSON.stringify(messages)).not.toContain(composition.event.hiddenFact)
      expect(messages[0].content).toContain('비용')
    }
  })
  it('should reject invalid or injected draft fields before contacting a provider', async () => {
    expect(
      await generateStory({...draft, model: 'unapproved'}, provider, new AbortController().signal),
    ).toEqual({code: 'input', ok: false})
    expect(requestProvider).not.toHaveBeenCalled()
  })
  it('should reject duplicate actions and fabricated rule fields in model output', async () => {
    vi.mocked(requestProvider).mockResolvedValue({
      ok: true,
      text: JSON.stringify({...story, energy: 0}),
    })
    expect(await generateStory(draft, provider, new AbortController().signal)).toEqual({
      code: 'output',
      ok: false,
    })
    vi.mocked(requestProvider).mockResolvedValue({
      ok: true,
      text: JSON.stringify({...story, choices: [story.choices[0], story.choices[0]]}),
    })
    expect(await generateStory(draft, provider, new AbortController().signal)).toEqual({
      code: 'output',
      ok: false,
    })
  })
  it('should preserve cancellation without translating it into a generation failure', async () => {
    const controller = new AbortController()
    controller.abort()
    expect(await generateStory(draft, provider, controller.signal)).toEqual({
      code: 'cancelled',
      ok: false,
    })
    expect(requestProvider).not.toHaveBeenCalled()
  })
})
