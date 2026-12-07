import {describe, expect, it} from 'vitest'
import {DEFAULT_PLAYER, EVENT_TASKS, playerContextSchema} from '../../../game/events/player-context'
import {ARTIFACT_IDS} from '../../../game/events/event-artifacts'
import {randomPlayerContext} from '../random-player-context'

describe('randomPlayerContext', () => {
  it.each([0, 1, 731, 4294967295])('should reproduce valid context for seed %i', (seed) => {
    const context = randomPlayerContext(seed, DEFAULT_PLAYER)
    expect(randomPlayerContext(seed, DEFAULT_PLAYER)).toEqual(context)
    expect(playerContextSchema.safeParse(context).success).toBe(true)
    expect(Object.keys(context.current.research).sort()).toEqual([...EVENT_TASKS].sort())
    for (const value of [
      context.current.energy,
      context.current.facility,
      context.current.food,
      context.current.personnel,
      ...Object.values(context.current.research),
    ]) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(10)
    }
    expect(context.artifacts.every((artifact) => artifact.available)).toBe(true)
  })
  it('should vary all current fields, research areas and artifact ownership across seeds', () => {
    const contexts = Array.from({length: 24}, (_, seed) =>
      randomPlayerContext(seed, DEFAULT_PLAYER),
    )
    for (const field of ['energy', 'facility', 'food', 'personnel'] as const) {
      expect(new Set(contexts.map((context) => context.current[field])).size).toBeGreaterThan(1)
    }
    for (const task of EVENT_TASKS) {
      expect(
        new Set(contexts.map((context) => context.current.research[task])).size,
      ).toBeGreaterThan(1)
    }
    for (const id of ARTIFACT_IDS) {
      expect(
        new Set(contexts.map((context) => context.artifacts.some((item) => item.id === id))).size,
      ).toBe(2)
    }
  })
  it('should preserve history, suspended traits and scale without mutating previous input', () => {
    const previous = structuredClone(DEFAULT_PLAYER)
    previous.traits.care = 8
    previous.decisions = [
      {
        choice: 'resolve',
        id: 'past',
        importance: 4,
        place: '오르사',
        summary: '조사함',
        task: 'analysis',
      },
    ]
    const snapshot = structuredClone(previous)
    const context = randomPlayerContext(731, previous)
    expect(context.decisions).toEqual(previous.decisions)
    expect(context.traits).toEqual(previous.traits)
    expect(context.scale).toEqual(previous.scale)
    expect(previous).toEqual(snapshot)
    expect(context.current).not.toEqual(previous.current)
  })
})
