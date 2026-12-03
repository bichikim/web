/** @vitest-environment node */
import {afterEach, describe, expect, it, vi} from 'vitest'
import {
  outcomeTextSchema,
  situationSchema,
} from '../../../experiments/event-composition/story-contract'
import {generateNarration} from '../generate-narration'
import {requestProvider} from '../request-provider'
vi.mock('../request-provider', () => ({requestProvider: vi.fn()}))
const provider = {kind: 'ollama', model: 'test', url: 'http://localhost/test'} as const
const messages = [
  {content: '사건을 작성한다.', role: 'system'},
  {content: JSON.stringify({facts: ['기록이 남아 있다.']}), role: 'user'},
] as const
const original = {
  story: '  수리 구간을 찾지 못했다. 어느 구간인지 특정하지 못했다.\n',
  title: ' 반복되는 실패 ',
}
const options = {
  messages,
  phase: 'outcomes' as const,
  provider,
  schema: outcomeTextSchema,
}
afterEach(() => vi.resetAllMocks())
describe('generateNarration', () => {
  it('should return the original prose unchanged after one request, including repetition and whitespace', async () => {
    vi.mocked(requestProvider).mockResolvedValue({ok: true, text: JSON.stringify(original)})
    const onDiagnostic = vi.fn()
    expect(
      await generateNarration({...options, onDiagnostic, signal: new AbortController().signal}),
    ).toEqual({
      data: original,
      ok: true,
    })
    expect(requestProvider).toHaveBeenCalledOnce()
    expect(onDiagnostic).not.toHaveBeenCalled()
  })
  it.each([
    ['invalid JSON', '{'],
    ['missing field', JSON.stringify({story: '본문'})],
    ['blank body', JSON.stringify({story: '  \n ', title: '제목'})],
    ['unexpected rule', JSON.stringify({...original, energy: 0})],
    ['invalid language', JSON.stringify({story: '기록を 확인했다.', title: '기록'})],
    ['mixed Chinese', JSON.stringify({story: '승무원們重新檢查了記錄。', title: '기록'})],
  ])('should reject %s without requesting a review or rewrite', async (_name, text) => {
    vi.mocked(requestProvider).mockResolvedValue({ok: true, text})
    expect(await generateNarration({...options, signal: new AbortController().signal})).toEqual({
      code: 'output',
      ok: false,
    })
    expect(requestProvider).toHaveBeenCalledOnce()
  })
  it('should reject deterministically duplicate choices without rewriting them', async () => {
    vi.mocked(requestProvider).mockResolvedValue({
      ok: true,
      text: JSON.stringify({
        choices: [
          {id: 'resolve-1', text: '기록을 확인한다.'},
          {id: 'resolve-2', text: '기록을 확인한다!'},
          {id: 'ignore', text: '무시한다.'},
        ],
        story: '기록이 남아 있다.',
        title: '기록',
      }),
    })
    const onDiagnostic = vi.fn()
    expect(
      await generateNarration({
        ...options,
        onDiagnostic,
        schema: situationSchema,
        signal: new AbortController().signal,
      }),
    ).toEqual({code: 'output', ok: false})
    expect(onDiagnostic).toHaveBeenCalledWith({
      details: ['duplicate-choice:choices.1.text'],
      phase: 'outcomes',
      reason: 'narration',
    })
    expect(requestProvider).toHaveBeenCalledOnce()
  })
  it('should preserve a provider failure without retrying', async () => {
    vi.mocked(requestProvider).mockResolvedValue({code: 'provider', ok: false})
    expect(await generateNarration({...options, signal: new AbortController().signal})).toEqual({
      code: 'provider',
      ok: false,
    })
    expect(requestProvider).toHaveBeenCalledOnce()
  })
  it.each(['cancelled', 'timeout'] as const)('should stop before a request on %s', async (code) => {
    const controller = new AbortController()
    controller.abort(new DOMException('stop', code === 'timeout' ? 'TimeoutError' : 'AbortError'))
    vi.mocked(requestProvider).mockResolvedValue({ok: true, text: JSON.stringify(original)})
    expect(await generateNarration({...options, signal: controller.signal})).toEqual({
      code,
      ok: false,
    })
    expect(requestProvider).not.toHaveBeenCalled()
  })
  it('should honor cancellation after a response without starting another request', async () => {
    const controller = new AbortController()
    vi.mocked(requestProvider).mockImplementation(async () => {
      controller.abort()
      return {ok: true, text: JSON.stringify(original)}
    })
    expect(await generateNarration({...options, signal: controller.signal})).toEqual({
      code: 'cancelled',
      ok: false,
    })
    expect(requestProvider).toHaveBeenCalledOnce()
  })
})
