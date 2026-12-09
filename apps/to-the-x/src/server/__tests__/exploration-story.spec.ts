import {afterEach, describe, expect, it, vi} from 'vitest'
import {explorationStory} from '../exploration-story'
import {requestProvider} from '../event-story/request-provider'
import {explorationFixture} from '../../game/__tests__/fixtures/exploration'
import {acceptExplorationStory} from '../../game/accept-exploration-story'
vi.mock('../event-story/request-provider', () => ({requestProvider: vi.fn()}))
const provider = {
  apiKey: 'test',
  kind: 'openai',
  model: 'gpt-6-luna',
  url: 'http://localhost/test',
} as const
afterEach(() => vi.clearAllMocks())
describe('explorationStory', () => {
  it('should send real stock and method to Luna without hidden draws and preserve raw prose', async () => {
    const {event: original, prose} = explorationFixture()
    const event = {
      ...original,
      plans: original.plans.map((plan) => ({
        ...plan,
        effects: [
          ...plan.effects.filter(
            (effect) => effect.kind !== 'quantity' || effect.target.startsWith('resolution:'),
          ),
          {
            delta: plan.kind === 'success' ? 1 : -1,
            kind: 'quantity' as const,
            target: 'stock:metal',
          },
        ],
      })),
    }
    vi.mocked(requestProvider).mockResolvedValue({ok: true, text: JSON.stringify(prose)})
    const result = await explorationStory(event, provider, new AbortController().signal)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('Expected game story')
    }
    const input = JSON.parse(vi.mocked(requestProvider).mock.calls[0][1][1].content)
    expect(input.context.resolutionMethod.id).toBe(event.method)
    expect(
      input.resourceContext.holdings.find(
        (quantity: {target: string}) => quantity.target === 'stock:metal',
      ).value,
    ).toBe(20)
    expect(input.context).not.toHaveProperty('draw')
    expect(input.context).not.toHaveProperty('explorationChance')
    expect(result.story.story).toBe(prose.story)
    expect(result.story.choices).toEqual(prose.choices)
    expect(
      result.story.outcomes.map((ending) => ({
        choiceId: ending.choiceId,
        effects: ending.effects,
        kind: ending.kind,
      })),
    ).toEqual(event.plans)
    expect(requestProvider).toHaveBeenCalledTimes(1)
  })
  it('should generate a story for an existing exploration that affects stored energy sources', async () => {
    const {event, prose, state} = explorationFixture()
    expect(event.plans.flatMap((plan) => plan.effects)).toContainEqual(
      expect.objectContaining({target: 'stock:energy-source'}),
    )
    vi.mocked(requestProvider).mockResolvedValue({ok: true, text: JSON.stringify(prose)})

    const result = await explorationStory(event, provider, new AbortController().signal)

    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('Expected game story')
    }
    expect(acceptExplorationStory(state, event.id, result.story)).not.toBeNull()
  })
  it('should reject already generated or malformed events before requesting Luna', async () => {
    expect((await explorationStory({}, provider, new AbortController().signal)).ok).toBe(false)
    expect(requestProvider).not.toHaveBeenCalled()
  })
})
