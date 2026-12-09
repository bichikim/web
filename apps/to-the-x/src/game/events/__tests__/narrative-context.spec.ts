import {describe, expect, it} from 'vitest'
import {DEFAULT_PLAYER} from '../player-context'
import {createNarrativeContext} from '../narrative-context'

const input = {
  actor: '앞서간 우리 팀',
  location: '루메라',
  player: DEFAULT_PLAYER,
  requirements: ['수용 공간', '승무원'],
}
describe('createNarrativeContext', () => {
  it('should leave personality scores out of narrative conditions', () => {
    expect(createNarrativeContext(input)).not.toHaveProperty('tendencies')
  })
  it('should describe player-owned conditions without inferring action feasibility', () => {
    const low = createNarrativeContext({
      ...input,
      player: {
        ...DEFAULT_PLAYER,
        current: {...DEFAULT_PLAYER.current, energy: 0.1, facility: 2, food: 0.1, personnel: 0.1},
      },
    })
    const high = createNarrativeContext({
      ...input,
      player: {
        ...DEFAULT_PLAYER,
        current: {...DEFAULT_PLAYER.current, energy: 8, facility: 9, food: 8, personnel: 6},
      },
    })
    expect(low.conditions.every((entry) => entry.band === 'low')).toBe(true)
    expect(
      low.conditions.every((entry) => entry.owner === 'player' && entry.location === 'mothership'),
    ).toBe(true)
    expect(low.stateFocus.map((entry) => entry.field)).toEqual(['personnel', 'facility', 'energy'])
    expect(high.stateFocus.every((entry) => entry.band === 'high')).toBe(true)
    expect(low.actionFeasibility).toBe('unassessed')
    expect(high.requirements).toEqual([
      {fulfillment: 'unassessed', name: '수용 공간'},
      {fulfillment: 'unassessed', name: '승무원'},
    ])
  })
  it('should keep encounter and player roles separate and not invent actors for environmental events', () => {
    const context = createNarrativeContext(input)
    expect(context.participants.player).toMatchObject({id: 'player', role: 'acting-side'})
    expect(context.participants.encounter).toMatchObject({
      id: 'encounter',
      name: '앞서간 우리 팀',
      role: 'encountered-side',
    })
    expect(createNarrativeContext({...input, actor: null}).participants.encounter).toBeNull()
  })
})
