/** @vitest-environment jsdom */
import {flush} from 'solid-js'
import {render} from '@solidjs/testing-library'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {type StoryModels, useStoryModels} from '../use-story-models'
import {requestModels} from '../request-models'
vi.mock('../request-models', () => ({requestModels: vi.fn()}))
const KEY = 'to-the-x.experiments.event-composition.model'
const mountModels = () => {
  let controller: StoryModels | undefined
  const view = render(() => {
    controller = useStoryModels()
    return null
  })
  if (controller === undefined) {
    throw new Error('Missing controller')
  }
  return {controller, unmount: view.unmount}
}
beforeEach(() => {
  localStorage.removeItem(KEY)
  vi.mocked(requestModels).mockResolvedValue({
    providers: [
      {id: 'ollama', models: ['local'], name: 'Ollama'},
      {id: 'openai', models: ['first', 'second'], name: 'OpenAI'},
    ],
    selection: {model: 'local', provider: 'ollama'},
  })
})
afterEach(() => {
  localStorage.removeItem(KEY)
  vi.clearAllMocks()
  vi.restoreAllMocks()
})
describe('useStoryModels', () => {
  it('should restore the selected provider and model after remounting', async () => {
    const first = mountModels()
    await Promise.resolve()
    flush()
    first.controller.chooseProvider('openai')
    flush()
    first.controller.chooseModel('second')
    flush()
    first.unmount()
    const next = mountModels()
    await Promise.resolve()
    flush()
    expect(next.controller.selection()).toEqual({model: 'second', provider: 'openai'})
  })
  it('should discard stale or malformed saved choices and use the server default', async () => {
    localStorage.setItem(KEY, JSON.stringify({model: 'missing', provider: 'openai'}))
    const stale = mountModels()
    await Promise.resolve()
    flush()
    expect(stale.controller.selection()).toEqual({model: 'local', provider: 'ollama'})
    stale.unmount()
    localStorage.setItem(KEY, '{')
    const malformed = mountModels()
    await Promise.resolve()
    flush()
    expect(malformed.controller.selection()).toEqual({model: 'local', provider: 'ollama'})
  })
  it('should keep selection usable when browser storage cannot be written', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Unavailable')
    })
    const current = mountModels()
    await Promise.resolve()
    flush()
    expect(() => current.controller.chooseProvider('openai')).not.toThrow()
    flush()
    expect(current.controller.selection()).toEqual({model: 'first', provider: 'openai'})
  })
})
