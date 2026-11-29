import {describe, expect, it} from 'vitest'
import {providerText} from '../provider-text'

describe('providerText', () => {
  it('should read final structured output without concatenating commentary', () => {
    const result = providerText('openai', {
      output: [
        {
          content: [{text: '{"draft":true}', type: 'output_text'}],
          phase: 'commentary',
          type: 'message',
        },
        {
          content: [{text: '{"outcomes":[]}', type: 'output_text'}],
          phase: 'final_answer',
          type: 'message',
        },
      ],
      status: 'completed',
    })
    expect(result).toEqual({ok: true, text: '{"outcomes":[]}'})
  })
  it('should not treat commentary alone as a completed result', () => {
    expect(
      providerText('openai', {
        output: [
          {content: [{text: '{}', type: 'output_text'}], phase: 'commentary', type: 'message'},
        ],
        status: 'completed',
      }),
    ).toEqual({code: 'output', ok: false})
  })
})
