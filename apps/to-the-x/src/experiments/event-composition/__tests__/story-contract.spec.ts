import {describe, expect, it} from 'vitest'
import {z} from 'zod'
import {
  outcomeStoriesSchema,
  outcomeTextSchema,
  situationSchema,
  storySchema,
} from '../story-contract'
import {EFFECT_CONTEXT, EFFECT_PLANS} from './effect-fixtures'

const choices = [
  {
    id: 'resolve-1',
    text: '생존자를 직접 구조한다.',
  },
  {
    id: 'resolve-2',
    text: '원격 지원으로 생존자의 이동을 돕는다.',
  },
  {id: 'ignore', text: '개입하지 않는다.'},
]
const situation = {choices, story: '구조 신호를 포착했다.', title: '반복 신호'}
describe('story contract', () => {
  it('should preserve an incident on a negative effect and reject it on a gain', () => {
    const flow = {
      action: choices[0].text,
      attempt: '선택한 기준으로 점검했다.',
      change: '제어 명령이 충돌했다.',
      impacts: [
        {
          cause: '  정비 부품이 파손됐다.  ',
          incident: '  제어 충돌로 연결이 갑자기 움직였다.  ',
          target: 'stock:food',
        },
      ],
    }
    const failure = {
      ...EFFECT_PLANS[2],
      choiceId: 'resolve-1',
      flow,
      story: '연결을 점검했지만 부품이 파손됐다.',
      title: '엇갈린 명령',
    }
    const story = {
      ...situation,
      choices: [choices[0], choices[2]],
      context: EFFECT_CONTEXT,
      outcomes: [
        {...EFFECT_PLANS[0], choiceId: 'resolve-1', story: '작업을 마쳤다.', title: '확인'},
        failure,
      ],
    }
    expect(storySchema.parse(story)).toEqual(story)
    expect(
      storySchema.safeParse({
        ...story,
        outcomes: [
          story.outcomes[0],
          {...failure, flow: {...flow, impacts: [{...flow.impacts[0], incident: ''}]}},
        ],
      }).success,
    ).toBe(false)
    expect(
      storySchema.safeParse({
        ...story,
        outcomes: [
          {
            ...story.outcomes[0],
            flow: {...flow, impacts: [{...flow.impacts[0], target: 'stock:metal'}]},
          },
          failure,
        ],
      }).success,
    ).toBe(false)
  })

  it('should preserve new outcome flows and reject a flow bound to another action', () => {
    const flow = {
      action: choices[0].text,
      attempt: '  선택한 구조 방침대로 현장에 접근했다.  ',
      change: '  현장 상황이 달라졌다.  ',
      impacts: [{cause: '  해당 작업으로 금속을 확보했다.  ', target: 'stock:metal'}],
    }
    const ending = {
      choiceId: 'resolve-1',
      story: '생존자를 보호했다.',
      title: '구조',
      ...EFFECT_PLANS[0],
      flow,
    }
    const story = {
      ...situation,
      choices: [choices[0], choices[2]],
      context: EFFECT_CONTEXT,
      outcomes: [ending],
    }
    expect(storySchema.parse(story)).toEqual(story)
    expect(
      storySchema.safeParse({
        ...story,
        outcomes: [{...ending, flow: {...flow, action: choices[1].text}}],
      }).success,
    ).toBe(false)
  })
  it('should continue accepting stored flows from the earlier result-text format', () => {
    const flow = {
      action: choices[0].text,
      change: '상황이 달라졌다.',
      result: '기존 결과 설명이다.',
    }
    const ending = {
      choiceId: 'resolve-1',
      story: '생존자를 보호했다.',
      title: '구조',
      ...EFFECT_PLANS[0],
      flow,
    }
    const story = {
      ...situation,
      choices: [choices[0], choices[2]],
      context: EFFECT_CONTEXT,
      outcomes: [ending],
    }
    expect(storySchema.parse(story)).toEqual(story)
  })
  it('should preserve stored causal flows that predate explicit attempts', () => {
    const story = {
      ...situation,
      choices: [choices[0], choices[2]],
      context: EFFECT_CONTEXT,
      outcomes: [
        {
          ...EFFECT_PLANS[0],
          choiceId: 'resolve-1',
          flow: {
            action: choices[0].text,
            change: '구조 작업 중 상황이 달라졌다.',
            impacts: [{cause: '작업 과정에서 금속을 확보했다.', target: 'stock:metal'}],
          },
          story: '생존자를 보호했다.',
          title: '구조',
        },
      ],
    }
    expect(storySchema.parse(story)).toEqual(story)
  })
  it.each(
    [[], [{cause: '관측되지 않은 다른 피해다.', target: 'ship'}]].map((impacts) => ({impacts})),
  )('should reject missing or unrelated effect links in a stored causal flow: %j', ({impacts}) => {
    const flow = {action: choices[0].text, change: '상황이 달라졌다.', impacts}
    const ending = {
      choiceId: 'resolve-1',
      story: '생존자를 보호했다.',
      title: '구조',
      ...EFFECT_PLANS[0],
      flow,
    }
    expect(
      storySchema.safeParse({
        ...situation,
        choices: [choices[0], choices[2]],
        context: EFFECT_CONTEXT,
        outcomes: [ending],
      }).success,
    ).toBe(false)
  })

  it.each(['기록の 표지', '승무원們重新檢查了記錄。', 'The ship was repaired.'])(
    'should reject foreign prose through the same pattern sent to the provider: %s',
    (story) => {
      const schema = z.toJSONSchema(outcomeTextSchema)
      const field = schema.properties!.story
      if (typeof field !== 'object') {
        throw new Error('Expected a prose field')
      }
      const pattern = new RegExp(field.pattern!)
      expect(pattern.test(story)).toBe(false)
      expect(outcomeTextSchema.safeParse({story, title: '기록'}).success).toBe(false)
    },
  )
  it('should preserve Korean paragraphs with Latin names, punctuation and original whitespace', () => {
    const original = {story: '  AI 보조 로봇이 멈췄다.\n“기록을 확인해.”  ', title: 'AI의 기록'}
    expect(outcomeTextSchema.parse(original)).toEqual(original)
  })
  it('should accept distinct action alternatives and exactly one unscored ignore choice', () => {
    expect(situationSchema.safeParse(situation).success).toBe(true)
  })
  it.each([1, 3, 4])('should accept %i actions without requiring the maximum', (count) => {
    const actions = Array.from({length: count}, (_, index) => ({
      id: `resolve-${index + 1}`,
      text: `대응 ${index + 1}을 선택한다.`,
    }))
    expect(
      situationSchema.safeParse({...situation, choices: [...actions, choices[2]]}).success,
    ).toBe(true)
  })
  it('should accept the single success ending of one action and reject missing endings', () => {
    const ending = {
      choiceId: 'resolve-1',
      story: '생존자를 보호했다.',
      title: '구조',
      ...EFFECT_PLANS[0],
    }
    const story = {
      ...situation,
      choices: [choices[0], choices[2]],
      context: EFFECT_CONTEXT,
      outcomes: [ending],
    }
    const text = {
      choiceId: ending.choiceId,
      kind: ending.kind,
      story: ending.story,
      title: ending.title,
    }
    expect(storySchema.safeParse(story).success).toBe(true)
    expect(outcomeStoriesSchema.safeParse({outcomes: [text]}).success).toBe(true)
    expect(storySchema.safeParse({...story, outcomes: []}).success).toBe(false)
    expect(outcomeStoriesSchema.safeParse({outcomes: []}).success).toBe(false)
  })
  it.each(
    [
      [choices[2]],
      [choices[0]],
      [choices[0], choices[1]],
      [choices[2], choices[0]],
      [choices[0], choices[2], choices[2]],
      [choices[0], choices[0], choices[2]],
      [choices[0], {...choices[1], text: choices[0].text}, choices[2]],
      [
        choices[0],
        choices[1],
        {...choices[2], traits: [{delta: 1, reason: '이전 규칙', trait: 'care'}]},
      ],
      [
        {...choices[0], traits: [{delta: 1.1, reason: '범위 초과', trait: 'care'}]},
        choices[1],
        choices[2],
      ],
    ].map((value) => [value]),
  )('should reject incomplete, repeated or invalid choice sets: %j', (invalid) => {
    expect(situationSchema.safeParse({...situation, choices: invalid}).success).toBe(false)
  })
  it('should reject a fifth action even when every choice has different wording', () => {
    const actions = Array.from({length: 5}, (_, index) => ({
      id: `resolve-${index + 1}`,
      text: `대응 ${index + 1}을 선택한다.`,
    }))
    expect(
      situationSchema.safeParse({...situation, choices: [...actions, choices[2]]}).success,
    ).toBe(false)
  })
  it('should require a complete distinct set of endings for each actionable choice', () => {
    const endings = choices.slice(0, 2).map((choice) => ({
      choiceId: choice.id,
      ...EFFECT_PLANS[0],
      story: '구조 경로를 확인했다.',
      title: '발견',
    }))
    const story = {...situation, context: EFFECT_CONTEXT, outcomes: endings}
    expect(storySchema.safeParse(story).success).toBe(true)
    expect(storySchema.safeParse({...story, outcomes: endings.slice(1)}).success).toBe(false)
    expect(storySchema.safeParse({...story, outcomes: [endings[0], endings[0]]}).success).toBe(
      false,
    )
    expect(
      storySchema.safeParse({...story, outcomes: [...endings, {...endings[0], choiceId: 'ignore'}]})
        .success,
    ).toBe(false)
  })
})
