import {describe, expect, it} from 'vitest'
import {providerRequest} from '../provider-request'

describe('providerRequest', () => {
  it('should budget structured causal planning separately from the introduction', () => {
    const provider = {apiKey: 'test', kind: 'openai', model: 'test'} as const
    expect(providerRequest(provider, [], 'effects').body).toMatchObject({max_output_tokens: 8192})
    expect(providerRequest(provider, [], 'situation').body).toMatchObject({max_output_tokens: 4096})
  })

  it('should leave local context space for the longer causal plan and its inputs', () => {
    const provider = {
      kind: 'ollama',
      model: 'test',
      url: 'http://127.0.0.1:11434/api/chat',
    } as const
    expect(providerRequest(provider, [], 'effects').body).toMatchObject({
      options: {num_ctx: 16384, num_predict: 8192},
    })
  })
})
