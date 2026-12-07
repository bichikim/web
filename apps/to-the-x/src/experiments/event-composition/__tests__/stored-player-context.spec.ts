import {describe, expect, it} from 'vitest'
import {DEFAULT_PLAYER} from '../../../game/events/player-context'
import {readPlayerContext, storePlayerContext} from '../stored-player-context'

const legacy = {
  current: {
    energy: 80,
    facility: 100,
    food: 80,
    notes: ['기록 유지'],
    personnel: 20,
    research: {analysis: 4},
  },
  decisions: [
    {
      choice: 'resolve',
      conditions: {energy: 6, food: 8, researchLevel: 4, risk: 15},
      id: 'first',
      importance: 95,
      place: '파코토',
      summary: '신호를 분석했다.',
      task: 'analysis',
    },
  ],
  traits: {care: 70, conservation: 82, curiosity: 40, risk: 24},
}
describe('stored player context', () => {
  it('should preserve old scores and records while defaulting absent artifact ownership to empty', () => {
    const {artifacts: _artifacts, ...player} = DEFAULT_PLAYER
    const restored = readPlayerContext(JSON.stringify({player, version: 2}))
    expect(restored.artifacts).toEqual([])
    expect(restored.traits).toEqual(player.traits)
    expect(restored.decisions).toEqual(player.decisions)
    const owned = {...restored, artifacts: [{available: true, id: 'ai-support-robot' as const}]}
    expect(readPlayerContext(storePlayerContext(owned))).toEqual(owned)
  })
  it('should migrate legacy scales while preserving record identities and meanings', () => {
    const restored = readPlayerContext(JSON.stringify(legacy))
    expect(restored).toMatchObject({
      current: {
        energy: 1.6,
        facility: 10,
        food: 1.6,
        personnel: 0.4,
        research: {analysis: 8},
      },
      decisions: [
        {
          conditions: {energy: 0.12, food: 0.16, researchLevel: 8, risk: 1.5},
          id: 'first',
          importance: 9.5,
        },
      ],
      scale: {maximum: 10, minimum: 0},
      traits: {care: 7, conservation: 8.2, curiosity: 4, risk: 2.4},
    })
    expect(restored.current).not.toHaveProperty('notes')
  })
  it('should discard notes from existing normalized storage without resetting other state', () => {
    const expected = {...DEFAULT_PLAYER, current: {...DEFAULT_PLAYER.current, food: 3.2}}
    const stored = JSON.stringify({
      player: {...expected, current: {...expected.current, notes: ['임의로 입력한 메모']}},
      version: 2,
    })
    const restored = readPlayerContext(stored)
    expect(restored).toEqual(expected)
    expect(JSON.parse(storePlayerContext(restored)).player.current).not.toHaveProperty('notes')
  })
  it('should preserve normalized values on repeated round trips and reject corrupt storage', () => {
    const value = {
      ...DEFAULT_PLAYER,
      current: {...DEFAULT_PLAYER.current, research: {analysis: 5.3}},
    }
    const stored = storePlayerContext(value)
    expect(readPlayerContext(stored)).toEqual(value)
    expect(readPlayerContext(storePlayerContext(readPlayerContext(stored)))).toEqual(value)
    expect(readPlayerContext('{')).toEqual(DEFAULT_PLAYER)
    expect(readPlayerContext(JSON.stringify({...legacy, traits: {care: -1}}))).toEqual(
      DEFAULT_PLAYER,
    )
    expect(readPlayerContext(JSON.stringify({player: value, version: 99}))).toEqual(DEFAULT_PLAYER)
  })
})
