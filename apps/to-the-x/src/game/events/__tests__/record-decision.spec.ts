import {describe, expect, it} from 'vitest'
import {DEFAULT_PLAYER} from '../player-context'
import {recordDecision} from '../record-decision'

const decision = {
  choice: 'resolve',
  choiceId: 'resolve-1',
  id: 'first',
  place: '파코토',
  risk: 4,
  summary: '격리실의 생존자를 구조한다.',
  task: 'rescue',
  traits: [
    {delta: 1, reason: '생존자 보호를 우선한다.', trait: 'care'},
    {delta: -0.5, reason: '위험한 접근 대신 원격 지원을 고른다.', trait: 'risk'},
  ],
} as const
describe('recordDecision', () => {
  it('should record an action only once while keeping suspended trait scores unchanged', () => {
    const updated = recordDecision(DEFAULT_PLAYER, decision)
    expect(updated.traits).toEqual(DEFAULT_PLAYER.traits)
    expect(updated.decisions).toHaveLength(1)
    expect(updated.decisions[0]).toMatchObject({choiceId: 'resolve-1'})
    expect(updated.decisions[0]).not.toHaveProperty('traits')
    expect(recordDecision(updated, decision)).toBe(updated)
    expect(DEFAULT_PLAYER.decisions).toHaveLength(0)
  })
  it('should neither change tendencies nor keep an ignored decision at any resource level', () => {
    const ignore = {...decision, choice: 'ignore' as const}
    const scarce = {...DEFAULT_PLAYER, current: {...DEFAULT_PLAYER.current, food: 0.2}}
    expect(recordDecision(scarce, ignore)).toBe(scarce)
    expect(recordDecision(DEFAULT_PLAYER, ignore)).toBe(DEFAULT_PLAYER)
  })
  it('should preserve existing scores even when a legacy decision contains trait deltas', () => {
    const player = {...DEFAULT_PLAYER, traits: {...DEFAULT_PLAYER.traits, care: 9.8, risk: 0.2}}
    expect(recordDecision(player, decision).traits).toEqual(player.traits)
  })
  it('should keep legacy decisions without inventing heuristic trait changes', () => {
    expect(recordDecision(DEFAULT_PLAYER, {...decision, traits: undefined}).traits).toEqual(
      DEFAULT_PLAYER.traits,
    )
  })
  it.each(
    [
      [{delta: 2, reason: '과도한 변화', trait: 'care' as const}],
      [{delta: 0, reason: '의미 없는 변화', trait: 'risk' as const}],
      [decision.traits[0], decision.traits[0]],
      [...decision.traits, {delta: 0.5, reason: '세 번째 변화', trait: 'curiosity' as const}],
    ].map((value) => [value]),
  )('should ignore obsolete trait proposals without changing scores: %j', (traits) => {
    const result = recordDecision(DEFAULT_PLAYER, {...decision, traits})
    expect(result.traits).toEqual(DEFAULT_PLAYER.traits)
    expect(result.decisions[0]).not.toHaveProperty('traits')
  })
})
