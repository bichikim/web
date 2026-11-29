import {describe, expect, it} from 'vitest'
import {narrationFields, narrationIssues} from '../narration-fields'

describe('narration fields', () => {
  it('should detect Japanese choices without treating machine IDs as prose', () => {
    const fields = narrationFields({
      choices: [
        {id: 'resolve-1', text: '観測記録を調べる。'},
        {id: 'resolve-2', text: '장치를 관찰한다.'},
        {id: 'ignore', text: '개입하지 않는다.'},
      ],
      story: '기록을 확인한다.',
      title: '장치의 흔적',
    })
    expect(narrationIssues(fields)).toEqual([
      expect.objectContaining({
        code: 'language',
        path: 'choices.0.text',
        quote: '観測記録を調べる。',
      }),
    ])
  })
  it('should reject an all-English ending and mixed Japanese inside Korean prose', () => {
    expect(
      narrationIssues(
        narrationFields({
          outcomes: {
            'resolve-1': {
              failure: {story: '기록의一部だけ를 확인했다.', title: '미해결'},
              success: {story: 'The ship has been repaired.', title: '분석 결과'},
            },
          },
        }),
      ),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({code: 'language', path: 'outcomes.resolve-1.success.story'}),
        expect.objectContaining({code: 'language', path: 'outcomes.resolve-1.failure.story'}),
      ]),
    )
  })
  it('should reject equal choices after punctuation and spacing normalization', () => {
    expect(
      narrationIssues(
        narrationFields({
          choices: [
            {id: 'resolve-1', text: '위험 변화를 분석한다.'},
            {id: 'resolve-2', text: '위험 변화를  분석한다!'},
          ],
        }),
      ),
    ).toEqual([expect.objectContaining({code: 'duplicate-choice', path: 'choices.1.text'})])
  })
  it('should reject Chinese prose even when one Korean word is present', () => {
    expect(
      narrationIssues(narrationFields({story: '승무원們重新檢查了記錄。', title: '남은 기록'})),
    ).toEqual([expect.objectContaining({code: 'language', path: 'story'})])
  })
  it('should preserve Korean prose containing AI names and different decisions', () => {
    expect(
      narrationIssues(
        narrationFields({
          choices: [
            {id: 'resolve-1', text: '공통 기준을 적용한다.'},
            {id: 'resolve-2', text: '개별 예외를 보존한다.'},
          ],
          story: 'AI 보조 로봇이 장치를 살핀다.',
          title: 'AI의 제안',
        }),
      ),
    ).toEqual([])
  })
})
