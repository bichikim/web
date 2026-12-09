/** @vitest-environment node */
import {z} from 'zod'
import {describe, expect, it} from 'vitest'
import {createSituationSchema} from '../create-situation-schema'

const patterns = (value: unknown): readonly string[] => {
  if (value === null || typeof value !== 'object') {
    return []
  }
  return Object.entries(value).flatMap(([key, item]) =>
    key === 'pattern' && typeof item === 'string' ? [item] : patterns(item),
  )
}
const frames = [
  {
    commitment: '재가동은 필요하지 않다고 판단한다.',
    id: 'resolve-1',
    priority: '재가동 불필요 판단',
  },
  {commitment: '재가동이 필요하다고 판단한다.', id: 'resolve-2', priority: '재가동 필요 판단'},
]
const situation = {
  choices: [
    {id: 'resolve-1', text: '재가동은 필요하지 않다고 판단한다. 안정된 균형 조건을 연구한다.'},
    {id: 'resolve-2', text: '재가동이 필요하다고 판단한다. 개입 필요 조건을 연구한다.'},
    {id: 'ignore', text: '개입하지 않는다.'},
  ],
  story: '관리 장치는 멈춰 있지만 순환은 안정돼 있다.',
  title: '안정된 순환',
}

describe('createSituationSchema', () => {
  it.each([0, 1])('should allow only registered action %i without filling every frame', (index) => {
    const input = {
      ...situation,
      choices: [situation.choices[index], situation.choices[2]],
    }
    expect(createSituationSchema(frames).parse(input)).toEqual(input)
  })
  it('should reject a softened decision before effects are requested', () => {
    const input = structuredClone(situation)
    input.choices[0].text = '재가동 없이 균형이 유지되는 조건을 연구한다.'
    expect(createSituationSchema(frames).safeParse(input).success).toBe(false)
  })

  it('should preserve original prose and optional context after an explicit decision', () => {
    const input = structuredClone(situation)
    input.choices[0].text += '  '
    expect(createSituationSchema(frames).parse(input)).toEqual(input)
  })

  it('should reject a decision assigned to the opposite action', () => {
    const input = structuredClone(situation)
    input.choices[0].text = situation.choices[1].text
    input.choices[1].text = situation.choices[0].text
    expect(createSituationSchema(frames).safeParse(input).success).toBe(false)
  })

  it('should constrain the provider pattern without unsupported schema composition', () => {
    const wire = z.toJSONSchema(createSituationSchema(frames))
    expect(JSON.stringify(wire)).not.toContain('"allOf"')
    const pattern = patterns(wire).find((value) => value.includes('재가동은'))
    if (pattern === undefined) {
      throw new Error('Missing action pattern')
    }
    const expression = new RegExp(pattern, 'u')
    expect(expression.test(situation.choices[0].text)).toBe(true)
    expect(expression.test('재가동 없이 균형 조건을 연구한다.')).toBe(false)
  })

  it('should reject unregistered action IDs instead of bypassing a required decision', () => {
    const input = structuredClone(situation)
    input.choices[0].id = 'resolve-3'
    expect(createSituationSchema(frames).safeParse(input).success).toBe(false)
  })

  it('should keep language constraints after the literal decision', () => {
    const input = structuredClone(situation)
    input.choices[0].text += 'あ'
    expect(createSituationSchema(frames).safeParse(input).success).toBe(false)
  })

  it('should treat punctuation in a registered decision as literal text', () => {
    const input = structuredClone(situation)
    input.choices[0].text = '기능(정지)을 유지한다. 관측을 이어간다.'
    const schema = createSituationSchema([
      {...frames[0], commitment: '기능(정지)을 유지한다.'},
      frames[1],
    ])
    expect(schema.parse(input)).toEqual(input)
    input.choices[0].text = '기능정지을 유지한다. 관측을 이어간다.'
    expect(schema.safeParse(input).success).toBe(false)
  })

  it('should retain free wording when no literal decision has been registered', () => {
    const input = structuredClone(situation)
    input.choices[0].text = '현재의 안정된 균형을 중심으로 연구한다.'
    expect(createSituationSchema([]).parse(input)).toEqual(input)
  })
})
