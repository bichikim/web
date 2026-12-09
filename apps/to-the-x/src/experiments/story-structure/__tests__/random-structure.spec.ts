import {describe, expect, it} from 'vitest'
import {structureSchema} from '../contract'
import {randomStructure} from '../random-structure'

describe('randomStructure', () => {
  it.each(['rescue', 'breakdown', 'signal'] as const)(
    'should compose valid reproducible %s structures with distinct actions',
    (kind) => {
      const source = randomStructure(731, kind)
      expect(randomStructure(731, kind)).toEqual(source)
      expect(structureSchema.safeParse(source).success).toBe(true)
      expect(new Set(source.choices.map((choice) => choice.action)).size).toBe(
        source.choices.length,
      )
      expect(
        new Set([1, 2, 3, 4].map((seed) => JSON.stringify(randomStructure(seed, kind)))).size,
      ).toBeGreaterThan(1)
    },
  )

  it('should provide only situation and constraint without fixing environmental details or rescue equipment', () => {
    const structure = randomStructure(731, 'rescue')
    for (const key of ['background', 'incident', 'risk', 'goal', 'obstacle']) {
      expect(structure).not.toHaveProperty(key)
    }
    expect(structure.situation).toBeTruthy()
    expect(structure.constraint).toBeTruthy()
    expect(JSON.stringify(structure)).not.toMatch(/빙편|화산재|모래|차폐 설비|수송선/)
    expect(structure.choices[1].cost).toMatchObject({energy: 2, timing: 'per-turn'})
    expect(structure.commonSuccess).toEqual([{delta: 1, target: 'population'}])
    expect(structure.choices.flatMap((choice) => choice.success?.effects ?? [])).not.toContainEqual(
      {
        delta: 1,
        target: 'population',
      },
    )
  })

  it('should distinguish rescuing one request from finding a way to rescue everyone', () => {
    const structures = Array.from({length: 20}, (_, index) => randomStructure(index, 'rescue'))
    const limited = structures.filter((entry) => entry.constraint === '한 곳만 구조할 수 있다.')
    const everyone = structures.filter((entry) => entry.constraint !== '한 곳만 구조할 수 있다.')
    expect(limited.length).toBeGreaterThan(0)
    expect(everyone.length).toBeGreaterThan(0)
    for (const entry of limited) {
      expect(entry.choices[0].action).toContain('첫 번째')
      expect(entry.choices[1].action).toContain('두 번째')
      expect(entry.choices.every((choice) => !choice.success?.result.includes('모두'))).toBe(true)
    }
    for (const entry of everyone) {
      expect(entry.choices.every((choice) => choice.success?.result.includes('모두'))).toBe(true)
    }
  })
})
