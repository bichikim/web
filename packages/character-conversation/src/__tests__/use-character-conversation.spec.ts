import {createRoot} from 'solid-js'
import {expect, test, vi} from 'vitest'
import {
  type ArchivedTurn,
  type ConversationArchive,
  ConversationArchiveConflictError,
  type ConversationOutboxState,
  type ConversationReply,
  type ConversationSummary,
} from '../types'
import {
  type CharacterConversationProvider,
  useCharacterConversation,
} from '../use-character-conversation'

const setup = (draftWhileBusy = false, archive?: ConversationArchive) => {
  const compression = Promise.withResolvers<ConversationSummary | undefined>()
  const reply = vi
    .fn<CharacterConversationProvider['reply']>()
    .mockImplementation(async (messages) => `답변: ${messages.at(-1)?.content}`)
  const summarize = vi
    .fn<NonNullable<CharacterConversationProvider['summarize']>>()
    .mockResolvedValue(undefined)
  const provider = {id: 'test', notice: '', reply, summarize}
  const {chat, dispose} = createRoot((dispose) => ({
    chat: useCharacterConversation({
      archive: () => archive,
      draftWhileBusy,
      provider: () => provider,
      retainTranscript: true,
      widgetId: () => 'ash',
    }),
    dispose,
  }))
  const send = (text: string) => {
    chat.edit(text)
    return chat.send()
  }
  return {chat, compression, dispose, reply, send, summarize}
}

const recordedTurn = (id: string, label: string): ArchivedTurn => ({
  answer: {text: `${label} 답변`},
  id,
  input: `${label} 질문`,
  source: {at: Date.now(), id: globalThis.crypto.randomUUID()},
})

const eventually = (check: () => void) => vi.waitFor(check, {interval: 2, timeout: 100})
const waitForArchive = (chat: ReturnType<typeof useCharacterConversation>) =>
  eventually(() => expect(chat.archiveBusy()).toBe(false))

test('should retain a completed reply and retry the same archive write without another model call', async () => {
  const generation = globalThis.crypto.randomUUID()
  const append = vi
    .fn<ConversationArchive['append']>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue('1')
  const archive: ConversationArchive = {
    append,
    compact: vi.fn().mockResolvedValue(undefined),
    open: vi.fn().mockResolvedValue({
      context: [],
      generation,
      nextCursor: null,
      summary: null,
      through: null,
      turns: [],
    }),
    page: vi.fn(),
    reset: vi.fn(),
  }
  const {chat, dispose, reply, send} = setup(true, archive)
  try {
    await waitForArchive(chat)
    await send('첫 질문')
    expect(chat.messages().map(({content}) => content)).toEqual(['첫 질문', '답변: 첫 질문'])
    expect(chat.draft()).toBe('')
    expect(chat.saveError()).toBeTruthy()
    await chat.retrySave()
    expect(reply).toHaveBeenCalledOnce()
    expect(append).toHaveBeenNthCalledWith(
      2,
      ...append.mock.calls[0]!.slice(0, 3),
      expect.any(AbortSignal),
    )
    expect(chat.saveError()).toBeNull()
  } finally {
    dispose()
  }
})

const durableArchive = () => {
  const generation = crypto.randomUUID()
  let stored: ConversationOutboxState | null = null
  const outbox = {
    read: vi.fn(async () => stored),
    write: vi.fn(async (value: ConversationOutboxState | null) => {
      stored = value
    }),
  }
  const snapshot = {
    context: [],
    generation,
    nextCursor: null,
    summary: null,
    through: null,
    turns: [],
  }
  const archive = {
    append: vi.fn<ConversationArchive['append']>().mockRejectedValue(new Error('offline')),
    compact: vi.fn<ConversationArchive['compact']>(),
    open: vi.fn<ConversationArchive['open']>().mockResolvedValue(snapshot),
    outbox,
    page: vi.fn<ConversationArchive['page']>(),
    reset: vi.fn<ConversationArchive['reset']>().mockRejectedValue(new Error('offline')),
  } satisfies ConversationArchive
  return {archive, generation, outbox, snapshot, stored: () => stored}
}

test('should send the original draft when conversation history must be reopened first', async () => {
  const fixture = durableArchive()
  fixture.archive.append.mockRejectedValueOnce(new ConversationArchiveConflictError())
  const {chat, dispose, reply, send} = setup(true, fixture.archive)
  try {
    await waitForArchive(chat)
    await send('첫 질문')
    const reopened = Promise.withResolvers<typeof fixture.snapshot>()
    fixture.archive.open.mockReturnValueOnce(reopened.promise)
    fixture.archive.append.mockResolvedValue('1')

    const request = send('보낼 질문')
    chat.edit('다음 질문')
    reopened.resolve({...fixture.snapshot, generation: crypto.randomUUID()})
    await request

    expect(reply.mock.lastCall?.[0].at(-1)?.content).toBe('보낼 질문')
    expect(chat.draft()).toBe('다음 질문')
  } finally {
    dispose()
  }
})

test('should keep a finished reply when the save is already in flight', async () => {
  const fixture = durableArchive()
  const writing = Promise.withResolvers<void>()
  const saved = Promise.withResolvers<string>()
  fixture.archive.append.mockImplementationOnce(() => {
    writing.resolve()
    return saved.promise
  })
  const {chat, dispose, send} = setup(true, fixture.archive)
  try {
    await waitForArchive(chat)
    const request = send('보관할 질문')
    await writing.promise
    chat.cancel()
    saved.resolve('1')
    await request

    expect(chat.messages().map(({content}) => content)).toEqual([
      '보관할 질문',
      '답변: 보관할 질문',
    ])
    expect(chat.draft()).toBe('')
    expect(fixture.stored()).toBeNull()
  } finally {
    dispose()
  }
})

test('should compact earlier restored turns without sending them as recent context', async () => {
  const fixture = durableArchive()
  const early = recordedTurn('1', '이전')
  const recent = recordedTurn('2', '최근')
  fixture.archive.open.mockResolvedValue({
    ...fixture.snapshot,
    compactionPrefix: [early],
    context: [recent],
    turns: [early, recent],
  })
  fixture.archive.append.mockResolvedValue('3')
  const {chat, dispose, reply, send, summarize} = setup(true, fixture.archive)
  summarize.mockResolvedValueOnce({messageCount: 2, text: '이전 요약'})
  try {
    await waitForArchive(chat)
    await send('지금 질문')

    expect(reply.mock.lastCall?.[0].map(({content}) => content)).toEqual([
      recent.input,
      recent.answer.text,
      '지금 질문',
    ])
    expect(summarize.mock.lastCall?.[0].compactionPrefix?.map(({content}) => content)).toEqual([
      early.input,
      early.answer.text,
    ])
    expect(fixture.archive.compact).toHaveBeenCalledWith(
      fixture.generation,
      {
        from: null,
        summary: '이전 요약',
        through: early.id,
      },
      expect.any(AbortSignal),
    )
  } finally {
    dispose()
  }
})

test('should restore an unsaved reply offline and upload the same turn when the connection returns', async () => {
  const fixture = durableArchive()
  const first = setup(true, fixture.archive)
  await waitForArchive(first.chat)
  await first.send('보관할 질문')
  const pending = fixture.stored()?.pending[0]
  expect(pending?.answer.text).toBe('답변: 보관할 질문')
  first.dispose()

  fixture.archive.open.mockRejectedValue(new Error('offline'))
  const second = setup(true, fixture.archive)
  try {
    await waitForArchive(second.chat)
    expect(second.chat.messages().map(({content}) => content)).toEqual([
      '보관할 질문',
      '답변: 보관할 질문',
    ])
    fixture.archive.open.mockResolvedValue(fixture.snapshot)
    fixture.archive.append.mockResolvedValue('1')
    globalThis.dispatchEvent(new Event('online'))
    await eventually(() => expect(fixture.stored()).toBeNull())
    expect(fixture.archive.append).toHaveBeenLastCalledWith(
      fixture.generation,
      null,
      pending,
      expect.any(AbortSignal),
    )
    expect(second.reply).not.toHaveBeenCalled()
  } finally {
    second.dispose()
  }
})

test('should checkpoint a restored outbox as a batch while saving turns in order', async () => {
  const fixture = durableArchive()
  const pending = ['처음', '다음', '마지막'].map((text) => {
    const {answer, input, source} = recordedTurn('1', text)
    return {answer, input, source}
  })
  await fixture.outbox.write({generation: fixture.generation, pending, resetPending: false})
  fixture.outbox.write.mockClear()
  fixture.archive.append.mockImplementation(async (_generation, after) => String(Number(after) + 1))
  const {chat, dispose} = setup(true, fixture.archive)
  try {
    await waitForArchive(chat)
    expect(
      fixture.archive.append.mock.calls.map(([, after, turn]) => [after, turn.source.id]),
    ).toEqual(pending.map((turn, index) => [index === 0 ? null : String(index), turn.source.id]))
    expect(fixture.outbox.write).toHaveBeenCalledTimes(2)
    expect(fixture.stored()).toBeNull()
  } finally {
    dispose()
  }
})

test('should clear an offline reset outbox and finish the reset before any upload on restart', async () => {
  const fixture = durableArchive()
  const first = setup(true, fixture.archive)
  await waitForArchive(first.chat)
  await first.send('지울 질문')
  expect(await first.chat.deleteHistory()).toBe(true)
  expect(first.chat.messages()).toEqual([])
  expect(fixture.stored()).toMatchObject({
    generation: fixture.generation,
    pending: [],
    resetPending: true,
  })
  first.dispose()

  const replacement = crypto.randomUUID()
  fixture.archive.reset.mockResolvedValue(replacement)
  const second = setup(true, fixture.archive)
  try {
    await eventually(() => expect(fixture.stored()).toBeNull())
    expect(fixture.archive.reset).toHaveBeenLastCalledWith(
      fixture.generation,
      expect.any(AbortSignal),
    )
    expect(fixture.archive.append).toHaveBeenCalledOnce()
    expect(second.chat.messages()).toEqual([])
    expect(second.reply).not.toHaveBeenCalled()
  } finally {
    second.dispose()
  }
})

test('should recognize a reply already saved before the connection dropped', async () => {
  const fixture = durableArchive()
  const {id, ...pending} = recordedTurn('1', '이미 저장한')
  await fixture.outbox.write({
    generation: fixture.generation,
    pending: [pending],
    resetPending: false,
  })
  const remote = {...pending, id}
  fixture.archive.open.mockResolvedValue({...fixture.snapshot, context: [remote], turns: [remote]})
  const {chat, dispose, reply} = setup(true, fixture.archive)
  try {
    await waitForArchive(chat)
    expect(fixture.stored()).toBeNull()
    expect(chat.messages().map(({content}) => content)).toEqual([
      pending.input,
      pending.answer.text,
    ])
    expect(fixture.archive.append).not.toHaveBeenCalled()
    expect(reply).not.toHaveBeenCalled()
  } finally {
    dispose()
  }
})

test('should recover an unreadable outbox before saving a new answer', async () => {
  const fixture = durableArchive()
  const {answer, input, source} = recordedTurn('1', '기기에 보관된')
  await fixture.outbox.write({
    generation: fixture.generation,
    pending: [{answer, input, source}],
    resetPending: false,
  })
  fixture.outbox.read.mockRejectedValueOnce(new Error('Device storage temporarily unavailable'))
  fixture.archive.append.mockImplementation(async (_generation, after) => String(Number(after) + 1))
  const {chat, dispose, reply, send} = setup(true, fixture.archive)
  try {
    await waitForArchive(chat)
    await send('새 질문')
    expect(fixture.archive.append.mock.calls.map((call) => call[2].input)).toEqual([
      input,
      '새 질문',
    ])
    expect(reply).toHaveBeenCalledOnce()
    expect(chat.messages().map(({content}) => content)).toEqual([
      input,
      answer.text,
      '새 질문',
      '답변: 새 질문',
    ])
  } finally {
    dispose()
  }
})

test('should sync the original reply on reconnect after a temporary device storage read failure', async () => {
  const fixture = durableArchive()
  const {answer, input, source} = recordedTurn('1', '기기에 보관된')
  await fixture.outbox.write({
    generation: fixture.generation,
    pending: [{answer, input, source}],
    resetPending: false,
  })
  fixture.outbox.read.mockRejectedValueOnce(new Error('Device storage temporarily unavailable'))
  fixture.archive.append.mockResolvedValue('1')
  const {chat, dispose, reply} = setup(true, fixture.archive)
  try {
    await waitForArchive(chat)
    globalThis.dispatchEvent(new Event('online'))
    await eventually(() => expect(fixture.stored()).toBeNull())
    expect(chat.messages().map(({content}) => content)).toEqual([input, answer.text])
    expect(reply).not.toHaveBeenCalled()
  } finally {
    dispose()
  }
})

test('should show a delayed acknowledgement at its saved position instead of as a second reply', async () => {
  const fixture = durableArchive()
  const {id, ...pending} = recordedTurn('1', '응답이 유실된')
  const latest = recordedTurn('2', '이후에 저장된')
  await fixture.outbox.write({
    generation: fixture.generation,
    pending: [pending],
    resetPending: false,
  })
  fixture.archive.open.mockResolvedValue({
    ...fixture.snapshot,
    context: [latest],
    nextCursor: latest.id,
    turns: [latest],
  })
  fixture.archive.append.mockResolvedValue(id)
  fixture.archive.page.mockResolvedValue({nextCursor: null, turns: [{...pending, id}]})
  const {chat, dispose} = setup(true, fixture.archive)
  try {
    await waitForArchive(chat)
    expect(chat.messages().filter(({content}) => content === pending.answer.text)).toHaveLength(0)
    expect(await chat.older()).toBe(true)
    expect(chat.messages().map(({content}) => content)).toEqual([
      pending.input,
      pending.answer.text,
      latest.input,
      latest.answer.text,
    ])
  } finally {
    dispose()
  }
})

test.each([false, true])(
  'should discard obsolete outbox data after the conversation changes (reset: %s)',
  async (resetPending) => {
    const fixture = durableArchive()
    const {answer, input, source} = recordedTurn('1', '이전 대화')
    await fixture.outbox.write({
      generation: crypto.randomUUID(),
      pending: resetPending ? [] : [{answer, input, source}],
      resetPending,
    })
    const {chat, dispose} = setup(true, fixture.archive)
    try {
      await waitForArchive(chat)
      expect(fixture.stored()).toBeNull()
      expect(fixture.archive.append).not.toHaveBeenCalled()
      expect(fixture.archive.reset).not.toHaveBeenCalled()
      expect(chat.messages()).toEqual([])
    } finally {
      dispose()
    }
  },
)

test('should narrate a streamed emotion segment before the final reply with the same bubble id', async () => {
  const first = {emotion: 'happy', text: '좋은 소식이 있어요!'}
  const second = {emotion: null, text: '천천히 들어보세요.'}
  const complete = Promise.withResolvers<ConversationReply>()
  const {chat, dispose} = createRoot((dispose) => ({
    chat: useCharacterConversation({
      provider: () => ({
        id: 'stream',
        notice: '',
        reply: (_messages, _signal, progress) => {
          progress({segments: [first], text: first.text})
          return complete.promise
        },
      }),
      streamNarration: () => true,
      widgetId: () => 'ash',
    }),
    dispose,
  }))
  try {
    chat.edit('무슨 소식이에요?')
    const sent = chat.send()
    await Promise.resolve()
    const spoken = chat.message()
    expect(spoken).toMatchObject({
      complete: false,
      expressions: [{emotion: 'happy'}],
      text: first.text,
    })
    complete.resolve({segments: [first, second], text: `${first.text} ${second.text}`})
    await sent
    expect(chat.message()).toMatchObject({id: spoken?.id, text: `${first.text} ${second.text}`})
    expect(chat.message()?.complete).not.toBe(false)
  } finally {
    dispose()
  }
})

test.each([
  {context: [recordedTurn('2', '이전')], raw: ['이전 질문', '이전 답변'], summary: null},
  {context: [], raw: [], summary: '저장된 요약'},
  {
    context: [recordedTurn('2', '미요약')],
    raw: ['미요약 질문', '미요약 답변'],
    summary: '저장된 요약',
  },
])(
  'should send only the restored active context when the summary is $summary',
  async ({context, raw, summary}) => {
    const hidden = recordedTurn('1', '목록에만 있는 과거 기록')
    const generation = globalThis.crypto.randomUUID()
    const archive: ConversationArchive = {
      append: vi.fn().mockResolvedValue('3'),
      compact: vi.fn().mockResolvedValue(undefined),
      open: vi.fn().mockResolvedValue({
        context,
        generation,
        nextCursor: null,
        summary,
        through: summary === null ? null : '1',
        turns: [hidden, ...context],
      }),
      page: vi.fn().mockResolvedValue({nextCursor: null, turns: []}),
      reset: vi.fn().mockResolvedValue(globalThis.crypto.randomUUID()),
    }
    const {chat, dispose, reply, send} = setup(false, archive)
    try {
      await waitForArchive(chat)
      expect(chat.messages()[0]?.content).toBe(hidden.input)
      await send('지금 입력')
      expect(reply).toHaveBeenCalledOnce()
      const call = reply.mock.lastCall
      expect(call?.[0].map(({content}) => content)).toEqual([...raw, '지금 입력'])
      expect(call?.[3]).toEqual(summary ?? undefined)
    } finally {
      dispose()
    }
  },
)

test.each(['kept', 'erased', 'untouched'] as const)(
  'should preserve the %s draft when a reply fails after sending',
  async (draft) => {
    const {chat, dispose, reply, send} = setup(true)
    try {
      const pending = Promise.withResolvers<string>()
      reply.mockReturnValueOnce(pending.promise)
      const request = send('첫 질문')
      expect(chat.draft()).toBe('')
      if (draft !== 'untouched') {
        chat.edit('다음 질문')
        if (draft === 'erased') {
          chat.edit('')
        }
      }
      pending.reject(new Error('연결 실패'))
      await request
      const remaining = {erased: '', kept: '다음 질문', untouched: '첫 질문'}
      expect(chat.draft()).toBe(remaining[draft])
      expect(chat.error()).toBe('연결 실패')
    } finally {
      dispose()
    }
  },
)

test('should keep the next draft when cancelling and ignore a late answer', async () => {
  const {chat, dispose, reply, send} = setup(true)
  try {
    const pending = Promise.withResolvers<string>()
    reply.mockReturnValueOnce(pending.promise)
    const request = send('첫 질문')
    chat.edit('다음 질문')
    chat.cancel()
    pending.resolve('늦은 답변')
    await request
    expect(chat.messages()).toEqual([])
    expect(chat.draft()).toBe('다음 질문')
  } finally {
    dispose()
  }
})

test('should keep answering during compression and use the summary with each newer turn', async () => {
  const {chat, compression, dispose, reply, send, summarize} = setup()
  summarize.mockReturnValueOnce(compression.promise)
  const ongoingReply = Promise.withResolvers<string>()

  try {
    await send('하나')
    expect(chat.busy()).toBe(false)
    expect(summarize).toHaveBeenCalledTimes(1)
    await send('둘')
    expect(summarize).toHaveBeenCalledTimes(1)
    expect(reply.mock.calls[1]?.[0].map(({content}) => content)).toEqual([
      '하나',
      '답변: 하나',
      '둘',
    ])
    expect(reply.mock.calls[1]?.[3]).toBeUndefined()

    reply.mockReturnValueOnce(ongoingReply.promise)
    const third = send('셋')
    compression.resolve({messageCount: 2, text: '첫 대화 요약'})
    await compression.promise
    ongoingReply.resolve('답변: 셋')
    await third
    await send('넷')

    expect(reply.mock.calls[3]?.[0].map(({content}) => content)).toEqual([
      '둘',
      '답변: 둘',
      '셋',
      '답변: 셋',
      '넷',
    ])
    expect(reply.mock.calls[3]?.[3]).toBe('첫 대화 요약')
    expect(chat.messages().map(({content}) => content)).toEqual([
      '하나',
      '답변: 하나',
      '둘',
      '답변: 둘',
      '셋',
      '답변: 셋',
      '넷',
      '답변: 넷',
    ])
  } finally {
    dispose()
  }
})

test('should abort compression on reset and ignore its late result in the new conversation', async () => {
  const {chat, compression, dispose, reply, send, summarize} = setup()
  summarize.mockReturnValueOnce(compression.promise)

  try {
    await send('이전 대화')
    chat.reset()
    expect(summarize.mock.calls[0]?.[1].aborted).toBe(true)
    compression.resolve({messageCount: 2, text: '이전 대화 요약'})
    await compression.promise
    await send('새 질문')
    expect(reply.mock.calls[1]?.[0]).toEqual([{content: '새 질문', role: 'user'}])
    expect(reply.mock.calls[1]?.[3]).toBeUndefined()
  } finally {
    dispose()
  }
})

test('should keep the original turns when compression fails', async () => {
  const {compression, dispose, reply, send, summarize} = setup()
  summarize.mockReturnValueOnce(compression.promise)

  try {
    await send('하나')
    compression.reject(new Error('요약 실패'))
    await compression.promise.catch(() => undefined)
    await send('둘')
    expect(reply.mock.calls[1]?.[0].map(({content}) => content)).toEqual([
      '하나',
      '답변: 하나',
      '둘',
    ])
    expect(reply.mock.calls[1]?.[3]).toBeUndefined()
  } finally {
    dispose()
  }
})
