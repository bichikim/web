/** @vitest-environment node */

import {expect, it} from 'vitest'
import {normalizeResponse} from '../normalize-response'

it('should mark a completed response with missing output as failed instead of throwing', () => {
  const normalized = normalizeResponse({
    id: 'resp_test',
    metadata: {},
    model: 'gpt-test',
    object: 'response',
    output: undefined,
    status: 'completed',
    usage: {input_tokens: 1, output_tokens: 1, total_tokens: 2},
  } as never)

  expect(normalized.status).toBe('failed')
})
