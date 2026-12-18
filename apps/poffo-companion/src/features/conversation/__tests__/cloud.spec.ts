import {invoke, isTauri} from '@tauri-apps/api/core'
import {afterEach, expect, test, vi} from 'vitest'
import type {ConversationMessage} from '@winter-love/character-conversation'
import {createCloudProvider} from '../cloud'

vi.mock('@tauri-apps/api/core', () => ({
  Channel: class {},
  invoke: vi.fn(),
  isTauri: vi.fn(),
}))

afterEach(() => vi.resetAllMocks())

test('should send a long archived answer with the next cloud question', async () => {
  vi.mocked(isTauri).mockReturnValue(true)
  vi.mocked(invoke).mockResolvedValue({text: '기록을 읽었어요.'})
  const cloud = createCloudProvider(vi.fn(), () => [])
  const history = [
    {content: '이야기를 길게 들려줘.', role: 'user'},
    {content: '가'.repeat(4001), role: 'assistant'},
    {content: '그다음은?', role: 'user'},
  ] satisfies ConversationMessage[]

  await cloud.reply(history, new AbortController().signal, vi.fn())

  expect(invoke).toHaveBeenCalledExactlyOnceWith(
    'companion_reply',
    expect.objectContaining({messages: history}),
  )
})

test('should summarize the gap from the restored archive before compacting recent turns', async () => {
  vi.mocked(isTauri).mockReturnValue(true)
  vi.mocked(invoke).mockResolvedValueOnce({text: '{"summary":"앞서 빠졌던 대화"}'})
  const cloud = createCloudProvider(vi.fn(), () => [])
  const earlier = [
    {content: '이전 질문', role: 'user'},
    {content: '이전 답변', role: 'assistant'},
  ] satisfies ConversationMessage[]
  const recent = [
    {content: '최근 질문', role: 'user'},
    {content: '최근 답변', role: 'assistant'},
  ] satisfies ConversationMessage[]

  await expect(
    cloud.summarize?.({compactionPrefix: earlier, messages: recent}, new AbortController().signal),
  ).resolves.toEqual({
    messageCount: 2,
    text: '앞서 빠졌던 대화',
  })
  expect(invoke).toHaveBeenCalledExactlyOnceWith(
    'companion_reply',
    expect.objectContaining({
      messages: earlier,
      summarize: true,
    }),
  )
})

test('should cancel streamed audio on the server without discarding the completed text', async () => {
  vi.mocked(isTauri).mockReturnValue(true)
  const native = Promise.withResolvers<{text: string}>()
  vi.mocked(invoke).mockReturnValueOnce(native.promise).mockResolvedValue(undefined)
  const profileId = '24e3a3f9-59b2-4b49-93f1-3f08f4b0f172'
  const onSettling = vi.fn()
  const cloud = createCloudProvider(
    vi.fn(),
    () => [],
    () => true,
    {onSettling, profileId: () => profileId},
  )
  const request = cloud.reply(
    [{content: '질문', role: 'user'}],
    new AbortController().signal,
    vi.fn(),
  )
  const args = vi.mocked(invoke).mock.calls[0]?.[1] as {
    readonly requestId: string
    readonly updates: {
      readonly onmessage: (update: {
        readonly type: 'complete'
        readonly reply: {readonly text: string}
      }) => void
    }
  }
  expect(args).toMatchObject({narrate: true, voiceProfileId: profileId})
  args.updates.onmessage({reply: {text: '답변'}, type: 'complete'})
  const answer = await request
  expect(answer).toMatchObject({text: '답변'})
  expect(onSettling.mock.calls).toEqual([[true]])
  if (typeof answer !== 'string') {
    await answer.audio?.getReader().cancel()
  }
  expect(invoke).toHaveBeenNthCalledWith(2, 'companion_cancel', {requestId: args.requestId})
  native.reject('cancelled')
  await vi.waitFor(() => expect(onSettling.mock.calls).toEqual([[true], [false]]), {
    interval: 1,
    timeout: 100,
  })
})

test('should compact and extract memory after three completed exchanges when configured', async () => {
  vi.mocked(isTauri).mockReturnValue(true)
  vi.mocked(invoke).mockResolvedValue({
    compaction: {method: 'turns', turns: 3},
    memoryAvailable: true,
    text: '답변',
  })
  const cloud = createCloudProvider(vi.fn(), () => [])
  const {signal} = new AbortController()
  const history: ConversationMessage[] = []
  const send = async (content: string) => {
    history.push({content, role: 'user'})
    await cloud.reply([...history], signal, vi.fn())
    history.push({content: '답변', role: 'assistant'})
  }

  await send('앞으로 음성 생성은 GPU를 우선으로 해줘.')
  await send('다음 질문')
  await expect(cloud.summarize?.({messages: history}, signal)).resolves.toBeUndefined()
  expect(invoke).toHaveBeenCalledTimes(2)
  await send('세 번째 질문')
  vi.mocked(invoke).mockResolvedValueOnce({memorySaved: false, text: '{"summary":"음성 설정"}'})
  await expect(cloud.summarize?.({messages: history}, signal)).resolves.toEqual({
    messageCount: 2,
    text: '음성 설정',
  })
  expect(invoke).toHaveBeenLastCalledWith(
    'companion_reply',
    expect.objectContaining({
      messages: [
        expect.objectContaining({
          content: '앞으로 음성 생성은 GPU를 우선으로 해줘.',
          source: expect.any(Object),
        }),
        {content: '답변', role: 'assistant'},
      ],
      remember: true,
      summarize: true,
    }),
  )
})

const messages = Array.from(
  {length: 20},
  (_, index): ConversationMessage => ({
    content: `메시지 ${index + 1}`,
    role: index % 2 === 0 ? 'user' : 'assistant',
  }),
)

test('should extract memory only when cloud history actually reaches the compaction threshold', async () => {
  vi.mocked(isTauri).mockReturnValue(true)
  vi.mocked(invoke).mockImplementation(async (_command, args) => {
    if (args !== undefined && 'summarize' in args && args.summarize === true) {
      return {memorySaved: true, text: '{"summary":"구간 요약"}'}
    }
    return {
      contextUsage: {contextWindow: 1_050_000, inputTokens: 10_000},
      memoryAvailable: true,
      text: '답변',
    }
  })
  const cloud = createCloudProvider(vi.fn(), () => [])
  const {signal} = new AbortController()
  const history: ConversationMessage[] = []

  // oxlint-disable no-await-in-loop -- Each exchange completes before the next one starts.
  for (let turn = 0; turn < 21; turn += 1) {
    history.push({content: `질문 ${turn}`, role: 'user'})
    await cloud.reply([...history], signal, vi.fn())
    history.push({content: '답변', role: 'assistant'})
    expect(await cloud.summarize?.({messages: history}, signal)).toBeUndefined()
  }
  // oxlint-enable no-await-in-loop
  expect(invoke).toHaveBeenCalledTimes(21)
  vi.mocked(invoke).mockResolvedValueOnce({
    contextUsage: {contextWindow: 1_050_000, inputTokens: 682_500},
    memoryAvailable: true,
    text: '답변',
  })
  history.push({content: '요약 기준 확인', role: 'user'})
  await cloud.reply([...history], signal, vi.fn())
  history.push({content: '답변', role: 'assistant'})
  await expect(cloud.summarize?.({messages: history}, signal)).resolves.toEqual({
    messageCount: 40,
    text: '구간 요약',
  })
  const summaryRequests = vi
    .mocked(invoke)
    .mock.calls.filter(
      ([, args]) => args !== undefined && 'summarize' in args && args.summarize === true,
    )
  expect(summaryRequests).toHaveLength(1)
  expect(summaryRequests[0]?.[1]).toMatchObject({remember: true})
  const payload = summaryRequests[0]?.[1]
  expect(payload !== undefined && 'messages' in payload && payload.messages).toMatchObject([
    {role: 'user', source: {at: expect.any(Number), id: expect.any(String)}},
    ...Array.from({length: 39}, () => expect.any(Object)),
  ])
})

test.each([0, 682_499])(
  'should keep the full short conversation below the model threshold at %i input tokens',
  async (inputTokens) => {
    vi.mocked(isTauri).mockReturnValue(true)
    vi.mocked(invoke).mockResolvedValue({
      contextUsage: {contextWindow: 1_050_000, inputTokens},
      text: '답변',
    })
    const cloud = createCloudProvider(vi.fn(), () => [])
    const {signal} = new AbortController()
    const requestMessages = messages.slice(0, -1)

    await cloud.reply(requestMessages, signal, vi.fn())
    await expect(cloud.summarize?.({messages}, signal)).resolves.toBeUndefined()
    expect(invoke).toHaveBeenCalledExactlyOnceWith(
      'companion_reply',
      expect.objectContaining({messages: requestMessages}),
    )
  },
)

test('should compact only whole turns within the API message limit', async () => {
  vi.mocked(isTauri).mockReturnValue(true)
  vi.mocked(invoke)
    .mockResolvedValueOnce({text: '답변'})
    .mockResolvedValueOnce({text: '{"summary":"이전 대화"}'})
  const cloud = createCloudProvider(vi.fn(), () => [])
  const {signal} = new AbortController()
  const history = Array.from(
    {length: 246},
    (_, index): ConversationMessage => ({
      content: `메시지 ${index + 1}`,
      role: index % 2 === 0 ? 'user' : 'assistant',
    }),
  )

  await cloud.reply(history.slice(0, -1), signal, vi.fn())
  await expect(cloud.summarize?.({messages: history}, signal)).resolves.toEqual({
    messageCount: 240,
    text: '이전 대화',
  })
  expect(invoke).toHaveBeenLastCalledWith(
    'companion_reply',
    expect.objectContaining({
      messages: history.slice(0, 240),
      summarize: true,
    }),
  )
})

test('should start compaction at the reported token threshold and keep answering while it runs', async () => {
  const compression = Promise.withResolvers<{text: string}>()
  const usage = {contextWindow: 1_050_000, inputTokens: 682_500}
  vi.mocked(isTauri).mockReturnValue(true)
  vi.mocked(invoke).mockResolvedValueOnce({contextUsage: usage, text: '답변'})
  vi.mocked(invoke).mockReturnValueOnce(compression.promise)
  vi.mocked(invoke).mockResolvedValueOnce({contextUsage: usage, text: '다음 답변'})
  const cloud = createCloudProvider(vi.fn(), () => [])
  const {signal} = new AbortController()
  const summary = '기존 요약'
  const next = [...messages, {content: '다음 질문', role: 'user'} as const]

  await cloud.reply(messages.slice(0, -1), signal, vi.fn(), summary)
  const pending = cloud.summarize?.({messages, summary}, signal)
  await expect(cloud.reply(next, signal, vi.fn(), summary)).resolves.toMatchObject({
    text: '다음 답변',
  })
  expect(invoke).toHaveBeenNthCalledWith(
    2,
    'companion_reply',
    expect.objectContaining({
      messages: messages.slice(0, -4),
      summarize: true,
      summary,
    }),
  )
  expect(invoke).toHaveBeenNthCalledWith(
    3,
    'companion_reply',
    expect.objectContaining({messages: next, summary}),
  )
  compression.resolve({text: '{"summary":"대화 요약"}'})
  await expect(pending).resolves.toEqual({messageCount: 16, text: '대화 요약'})
})
