import {afterEach, expect, test, vi} from 'vitest'
import {prepareModel} from '../device-model'

const {complete, load} = vi.hoisted(() => ({
  complete: vi.fn(() => Promise.resolve()),
  load: vi.fn(() => Promise.resolve()),
}))

vi.mock('@huggingface/transformers', () => ({
  AutoTokenizer: {from_pretrained: vi.fn(() => Promise.resolve({}))},
  env: {},
}))
vi.mock('@wllama/wllama/esm/index.js', () => ({
  Wllama: class {
    createChatCompletion = complete
    loadModel = load
  },
}))
vi.mock('../download-weights', () => ({
  downloadWeights: vi.fn(() => Promise.resolve(new Blob(['model']))),
}))

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

test('should generate a device reply without running a reasoning pass or retrying a blank reply', async () => {
  const response = new Response('template')
  vi.stubGlobal('caches', {
    open: () => Promise.resolve({match: () => Promise.resolve(response)}),
  })
  const model = await prepareModel(vi.fn())
  const messages = [{content: '안녕', role: 'user'}] as const

  await expect(model.generate([...messages])).resolves.toBe('')

  expect(load).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({reasoning: false}))
  expect(complete).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({chat_template_kwargs: {enable_thinking: false}, messages}),
  )
})
