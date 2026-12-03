import {describe, expect, it} from 'vitest'
import {structureSchema} from '../contract'
import {randomStructure} from '../random-structure'

describe('structureSchema', () => {
  it('should accept one action with all optional costs and effects omitted', () => {
    const source = randomStructure(1, 'rescue')
    const structure = {
      choices: [{action: '생존자를 구조한다.', id: 'A'}],
      constraint: source.constraint,
      situation: source.situation,
    }
    expect(structureSchema.safeParse(structure).success).toBe(true)
  })

  it('should reject duplicate choices, blank facts, unknown effect targets and negative costs', () => {
    const source = randomStructure(1, 'rescue')
    const action = source.choices[0]
    for (const structure of [
      {...source, choices: []},
      {...source, choices: [action, action]},
      {...source, situation: '  '},
      {...source, constraint: '  '},
      {...source, background: '과거의 배경 필드'},
      {...source, commonSuccess: [{delta: 1, target: 'invented'}]},
      {...source, choices: [{...action, cost: {energy: -1, timing: 'once', turns: 1}}]},
    ]) {
      expect(structureSchema.safeParse(structure).success).toBe(false)
    }
  })
})
