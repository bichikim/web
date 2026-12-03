/** @vitest-environment node */
import {describe, expect, it, vi} from 'vitest'
import {z} from 'zod'
import {parseStoryOutput} from '../parse-story-output'

const schema = z.strictObject({title: z.string().min(1)})
describe('parseStoryOutput', () => {
  it('should report the stage and schema path without exposing model content', () => {
    const onDiagnostic = vi.fn()
    const result = parseStoryOutput({
      onDiagnostic,
      phase: 'situation',
      schema,
      text: '{"title":"","private":"hidden"}',
    })
    expect(result).toEqual({code: 'output', ok: false})
    expect(onDiagnostic).toHaveBeenCalledWith({
      details: ['title:too_small', ':unrecognized_keys'],
      phase: 'situation',
      reason: 'schema',
    })
    expect(JSON.stringify(onDiagnostic.mock.calls)).not.toContain('hidden')
  })
  it('should reject repeated JSON instead of accepting a valid prefix', () => {
    const onDiagnostic = vi.fn()
    expect(
      parseStoryOutput({
        onDiagnostic,
        phase: 'effects',
        schema,
        text: '{"title":"first"}\n{"title":"second"}',
      }),
    ).toEqual({code: 'output', ok: false})
    expect(onDiagnostic).toHaveBeenCalledWith({phase: 'effects', reason: 'json'})
  })
  it('should return valid parsed data without reporting a failure', () => {
    const onDiagnostic = vi.fn()
    expect(
      parseStoryOutput({onDiagnostic, phase: 'outcomes', schema, text: '{"title":"결과"}'}),
    ).toEqual({data: {title: '결과'}, ok: true})
    expect(onDiagnostic).not.toHaveBeenCalled()
  })
})
