/** @vitest-environment node */
import {afterEach, describe, expect, it, vi} from 'vitest'
import {generateStory} from '../generate-story'
import {requestProvider} from '../../event-story/request-provider'
import {composeBrief} from '../../../experiments/event-composition/brief/compose-brief'
import {randomSetup} from '../../../experiments/event-composition/brief/random-setup'
import {applyOutcomeEffects} from '../../../game/events/apply-outcome-effects'
vi.mock('../../event-story/request-provider', () => ({requestProvider: vi.fn()}))
const provider = {kind: 'ollama', model: 'test', url: 'http://127.0.0.1:11434/api/chat'} as const
const setup = {...randomSetup(731), choiceCount: 3, partial: true}
const output = () => {
  const composition = composeBrief(setup)
  if (!composition.ok) {
    throw new Error('Expected valid setup')
  }
  return {
    choices: [
      {id: 'resolve-1', text: '문을 연다.'},
      {id: 'resolve-2', text: '벽을 뚫는다.'},
      {id: 'ignore', text: '개입하지 않는다.'},
    ],
    outcomes: composition.narration.outcomes.map((entry) => ({
      choiceId: entry.choiceId,
      kind: entry.kind,
      story: ' 문 너머를 확인했다.\n현장에 기록이 남았다. ',
      title: '문 너머',
    })),
    story: '먼지가 문틈에서 흘러나왔다.\n아직 안쪽은 보이지 않는다.',
    title: ' 닫힌 문 ',
  }
}
afterEach(() => vi.clearAllMocks())
describe('template-free generateStory', () => {
  it.each([
    'research',
    'analysis',
    'repair',
    'rescue',
    'transport',
    'negotiation',
    'containment',
  ] as const)(
    'should send %s as the crisis resolution method without changing stored setup',
    async (method) => {
      vi.mocked(requestProvider).mockResolvedValue({ok: true, text: JSON.stringify(output())})
      const configured = {...setup, place: 'rocky', task: method, trigger: 'exploration'}
      const result = await generateStory(configured, provider, new AbortController().signal)
      expect(result.ok).toBe(true)
      const input = JSON.parse(vi.mocked(requestProvider).mock.calls[0][1][1].content)
      expect(input.context.resolutionMethod).toMatchObject({id: method})
      expect(input.context).not.toHaveProperty('task')
      expect(input.context.trigger).toEqual({id: 'exploration', name: '탐사'})
      expect(configured.task).toBe(method)
      expect(requestProvider).toHaveBeenCalledTimes(1)
    },
  )

  it('should pass edited effects to the provider and attach the same values to the returned story', async () => {
    vi.mocked(requestProvider).mockResolvedValue({ok: true, text: JSON.stringify(output())})
    const edited = {
      ...setup,
      outcomeEdits: [
        {
          choiceId: 'resolve-1',
          gain: {amount: 1, target: 'stock:energy'},
          kind: 'success',
          loss: null,
        },
      ],
    }
    const result = await generateStory(edited, provider, new AbortController().signal)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('Expected edited story')
    }
    const input = JSON.parse(vi.mocked(requestProvider).mock.calls[0][1][1].content)
    expect(
      input.resourceContext.definitions.find((entry: {id: string}) => entry.id === 'energy')
        .documentation,
    ).toContain('생명유지')
    const offered = input.outcomes.find(
      (entry: {choiceId: string; kind: string}) =>
        entry.choiceId === 'resolve-1' && entry.kind === 'success',
    )
    expect(offered.amounts).toEqual([
      {delta: 1, maximumChange: 10, name: '에너지', target: 'stock:energy'},
    ])
    expect(
      result.story.outcomes.find(
        (entry) => entry.choiceId === 'resolve-1' && entry.kind === 'success',
      )?.effects,
    ).toEqual(offered.effects)
    expect(requestProvider).toHaveBeenCalledTimes(1)
  })

  it('should make one request and preserve original prose while attaching the fixed effects', async () => {
    const original = output()
    vi.mocked(requestProvider).mockResolvedValue({ok: true, text: JSON.stringify(original)})
    const result = await generateStory(setup, provider, new AbortController().signal)
    expect(requestProvider).toHaveBeenCalledTimes(1)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('Expected story')
    }
    expect(result.story.title).toBe(original.title)
    expect(result.story.story).toBe(original.story)
    expect(result.story.choices).toEqual(original.choices)
    for (const [index, ending] of result.story.outcomes.entries()) {
      expect(ending.story).toBe(original.outcomes[index].story)
      const composition = composeBrief(setup)
      if (!composition.ok) {
        throw new Error('Expected brief')
      }
      expect(ending.effects).toEqual(composition.narration.outcomes[index].effects)
      expect(
        applyOutcomeEffects({
          context: result.story.context,
          effects: ending.effects,
          kind: ending.kind,
          resolution: 'event',
        }).ok,
      ).toBe(true)
    }
    const messages = vi.mocked(requestProvider).mock.calls[0][1]
    const input = JSON.parse(messages[1].content)
    expect(input.choiceRules).toEqual({
      actionIds: ['resolve-1', 'resolve-2'],
      ignoreId: 'ignore',
      total: 3,
    })
    expect(input.context).not.toHaveProperty('preset')
    expect(input.context).not.toHaveProperty('seed')
    expect(input.outcomes).toHaveLength(6)
  })
  it.each(['missing-ending', 'extra-choice', 'duplicate-ending'])(
    'should reject %s without correction or retry',
    async (issue) => {
      const original = output()
      const invalid =
        issue === 'extra-choice'
          ? {...original, choices: [...original.choices, original.choices[0]]}
          : {
              ...original,
              outcomes:
                issue === 'missing-ending'
                  ? original.outcomes.slice(1)
                  : original.outcomes.map((entry) => ({...entry, kind: 'success'})),
            }
      vi.mocked(requestProvider).mockResolvedValue({ok: true, text: JSON.stringify(invalid)})
      expect(await generateStory(setup, provider, new AbortController().signal)).toEqual({
        code: 'output',
        ok: false,
      })
      expect(requestProvider).toHaveBeenCalledTimes(1)
    },
  )
  it('should send collective framing and player membership through the actual provider boundary', async () => {
    vi.mocked(requestProvider).mockResolvedValue({ok: true, text: JSON.stringify(output())})
    const edited = {
      ...setup,
      outcomeEdits: [
        {
          choiceId: 'resolve-1',
          gain: null,
          kind: 'failure',
          loss: {amount: 1, target: 'population'},
        },
      ],
    }
    const result = await generateStory(edited, provider, new AbortController().signal)
    expect(result.ok).toBe(true)
    const messages = vi.mocked(requestProvider).mock.calls[0][1]
    const input = JSON.parse(messages[1].content)
    expect(
      input.resourceContext.population.outcomes.find(
        (impact: {choiceId: string; kind: string}) =>
          impact.choiceId === 'resolve-1' && impact.kind === 'failure',
      ),
    ).toMatchObject({
      after: 19,
      before: 20,
      holder: {owner: 'player'},
      transition: 'loss-of-existing-members',
    })
    expect(input.resourceContext.population.scale.kind).toBe('large-group')
    expect(input.resourceContext.population.externalResidents.membership).toBe(
      'not-player-until-joined',
    )
    expect(requestProvider).toHaveBeenCalledTimes(1)
  })
  it('should send actual completion and orbital boundaries without changing the raw prose', async () => {
    const original = output()
    vi.mocked(requestProvider).mockResolvedValue({ok: true, text: JSON.stringify(original)})
    const result = await generateStory(
      {...setup, place: 'orbit', task: 'rescue', trigger: 'exploration'},
      provider,
      new AbortController().signal,
    )
    expect(result.ok).toBe(true)
    const input = JSON.parse(vi.mocked(requestProvider).mock.calls[0][1][1].content)
    expect(input.context.scene).toMatchObject({
      domain: 'orbital-space',
      planetRole: 'reference-body',
    })
    expect(input.context.taskScope).toMatchObject({
      rewardsDefineScope: false,
      sharedAcrossChoices: true,
    })
    expect(
      input.outcomes
        .filter((entry: {kind: string}) => entry.kind === 'partial')
        .map((entry: {completion: {status: string}}) => entry.completion.status),
    ).toEqual(['complete', 'complete'])
    if (!result.ok) {
      throw new Error('Expected original story')
    }
    expect(result.story.story).toBe(original.story)
    expect(requestProvider).toHaveBeenCalledTimes(1)
  })

  it('should reject obsolete template requests before contacting the provider', async () => {
    expect(
      await generateStory({...setup, preset: 'rescue'}, provider, new AbortController().signal),
    ).toEqual({code: 'input', ok: false})
    expect(requestProvider).not.toHaveBeenCalled()
  })
})
