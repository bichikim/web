/** @vitest-environment node */
import {storyChoices, storyEndings} from './story-fixtures'
import {EFFECT_CONTEXT, EFFECT_PLANS} from './effect-fixtures'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {requestStory} from '../request-story'
import {randomDraft} from '../random-draft'
import {STORY_PATH} from '../story-contract'
const draft = randomDraft(731)
const selection = {model: 'test', provider: 'openai'} as const
const story = {
  choices: storyChoices('조사한다.', '무시한다.'),
  context: EFFECT_CONTEXT,
  outcomes: storyEndings([
    {
      effects: EFFECT_PLANS[0].effects,
      kind: 'success',
      story: '기록을 확보했다.',
      title: '성공 결과',
    },
  ]),
  story: '장치가 반복 작동한다.',
  title: '정지하지 않는 장치',
}
afterEach(() => vi.unstubAllGlobals())
describe('requestStory', () => {
  it('should send the draft and cancellation signal and accept a validated story', async () => {
    const result = {model: 'test', ok: true, story}
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(result)))
    vi.stubGlobal('fetch', fetch)
    const signal = new AbortController().signal
    expect(await requestStory(draft, signal, selection)).toEqual(result)
    expect(fetch).toHaveBeenCalledWith(
      STORY_PATH,
      expect.objectContaining({body: JSON.stringify({draft, selection}), signal}),
    )
  })
  it('should reject invented actions and successful payloads on unsuccessful HTTP responses', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({model: 'test', ok: true, story}), {status: 502}),
      )
    vi.stubGlobal('fetch', fetch)
    expect(await requestStory(draft, new AbortController().signal, selection)).toEqual({
      code: 'provider',
      ok: false,
    })
    fetch.mockResolvedValue(
      new Response(
        JSON.stringify({
          model: 'test',
          ok: true,
          story: {...story, choices: [{id: 'attack', text: '공격한다.'}]},
        }),
      ),
    )
    expect(await requestStory(draft, new AbortController().signal, selection)).toEqual({
      code: 'provider',
      ok: false,
    })
  })
  it('should report cancellation without retrying the request', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetch = vi.fn().mockRejectedValue(new DOMException('Cancelled', 'AbortError'))
    vi.stubGlobal('fetch', fetch)
    expect(await requestStory(draft, controller.signal, selection)).toEqual({
      code: 'cancelled',
      ok: false,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
