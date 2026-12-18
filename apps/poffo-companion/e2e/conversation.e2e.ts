import {expect, type Page, test} from 'playwright/test'
import {fileURLToPath} from 'node:url'
import type {ArchivedTurn, ConversationReply} from '@winter-love/character-conversation'
import {DEFAULT_POFFO_SPEECH, type PoffoSpeech} from '@winter-love/wallpaper/settings/library-model'
import {DEFAULT_POFFO_VOICE} from '@winter-love/wallpaper/settings/voice'
import type {ReplyFrame} from '../../poffo/src/companion/reply-stream'
import type {EmotionOption} from '../../poffo/src/companion/narrated-reply'

interface MockReplyRequest {
  readonly emotions: readonly EmotionOption[]
  readonly requestId: string
  readonly updates: {onmessage: (frame: ReplyFrame) => void}
}

const mockConversation = async (
  page: Page,
  voiceEnabled: boolean,
  savedSpeech?: Pick<PoffoSpeech, 'enabled' | 'showCharacter' | 'wrap' | 'semanticBindings'>,
) => {
  await page.addInitScript(
    (settings) => localStorage.setItem('poffo-companion:widget:ash', JSON.stringify(settings)),
    {
      mode: 'local',
      speech: {
        ...DEFAULT_POFFO_SPEECH,
        semanticBindings: [],
        ...savedSpeech,
        voice: {...DEFAULT_POFFO_VOICE, enabled: voiceEnabled},
      },
    },
  )
  await mockCloudVoice(page)
}

const publish = (page: Page, message: Partial<ConversationReply> & {frame?: ReplyFrame}) =>
  page.evaluate((update) => {
    const channel = new BroadcastChannel('companion-model-test')
    channel.postMessage(update)
    channel.close()
  }, message)

test('offers the loaded character’s narration gestures and prepared hand poses to chat', async ({
  page,
}) => {
  await mockConversation(page, false, {
    enabled: true,
    semanticBindings: undefined,
    showCharacter: true,
    wrap: true,
  })
  let emotions: readonly EmotionOption[] | undefined
  await page.exposeFunction('captureCompanionEmotions', (value: readonly EmotionOption[]) => {
    emotions = value
  })
  await page.addInitScript(() => {
    const channel = new BroadcastChannel('companion-model-test')
    channel.onmessage = ({data}: MessageEvent<{emotions?: readonly EmotionOption[]}>) => {
      const fixture = globalThis as typeof globalThis & {
        readonly captureCompanionEmotions: (emotions: readonly EmotionOption[]) => Promise<void>
      }
      if (data.emotions !== undefined) {
        void fixture.captureCompanionEmotions(data.emotions)
      }
    }
  })
  await page.goto('/')
  const stage = page.getByRole('region', {name: 'Ash 캐릭터'})
  await expect(stage.locator('canvas')).toBeVisible()
  await expect(stage.getByRole('status', {name: '캐릭터 불러오는 중'})).toHaveCount(0, {
    timeout: 15_000,
  })
  await page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'}).fill('주위를 한번 둘러봐 줘.')
  await page.getByRole('button', {name: '보내기'}).click()
  await expect
    .poll(() => emotions?.map(({id}) => id))
    .toEqual(expect.arrayContaining(['ash:glance-around', 'ash:nod', 'ash:thumbs-up']))
  expect(emotions?.map(({id}) => id)).not.toContain('ash:walking')
})

test('keeps character chat visible and wraps replies with legacy speech preferences', async ({
  page,
}) => {
  await mockConversation(page, false, {enabled: false, showCharacter: false, wrap: false})
  await page.goto('/')
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  await page.getByRole('button', {exact: true, name: '립싱크 편집'}).click()
  const settings = page.getByRole('dialog', {name: '설정'})
  await expect(settings.getByText('본문 보기', {exact: true})).toHaveCount(0)
  await expect(settings.getByRole('switch', {name: /말풍선 표시|캐릭터와 대화 표시/u})).toHaveCount(
    0,
  )
  await settings.getByRole('button', {exact: true, name: '닫기'}).click()

  await page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'}).fill('긴 답변을 보여줘.')
  await page.getByRole('button', {name: '보내기'}).click()
  const history = page.getByRole('log', {name: '대화 기록'})
  await expect(history.getByRole('status')).toHaveText('생각중 ...')
  await publish(page, {text: '긴한국어문장'.repeat(40)})
  const reply = history.getByRole('region', {name: '캐릭터 응답'})
  const paragraph = reply.getByRole('paragraph')
  await expect(paragraph).toHaveCSS('white-space', 'pre-wrap')
  await expect(paragraph).toHaveCSS('overflow-wrap', 'anywhere')
  await expect
    .poll(() => reply.evaluate((element) => element.scrollWidth <= element.clientWidth))
    .toBe(true)
})

test('shows a pending cloud reply with a cancel action', async ({page}) => {
  await mockConversation(page, false)
  await page.goto('/')
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const send = page.getByRole('button', {name: '보내기'})
  const history = page.getByRole('log', {name: '대화 기록'})
  const progress = history.getByRole('listitem').last()
  const input = page.getByRole('group', {name: '메시지 입력'})
  const defaultShape = input.locator('.companion-composer-stroke-default .companion-composer-shape')
  await expect(defaultShape).toHaveCSS('backdrop-filter', 'blur(12px)')
  await expect(defaultShape).toHaveCSS('background-color', /0\.68\)/u)
  await expect(defaultShape).toHaveCSS('border-bottom-right-radius', '2px')
  await expect(defaultShape).toHaveCSS('border-bottom-left-radius', '19px')
  await composer.fill('오늘 뭐 할까?')
  const outline = input.locator('.companion-composer-stroke-focus .companion-composer-shape')
  await expect(outline).toHaveCSS('box-shadow', /rgb\(0, 89, 184\)/u)
  await expect(outline).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(outline).toHaveCSS('border-bottom-right-radius', '2px')
  await expect(outline).toHaveCSS('border-bottom-left-radius', '19px')
  await send.click()
  await expect(progress.getByRole('status')).toHaveText('생각중 ...')
  const sent = history.getByRole('listitem').first()
  await expect(sent).toHaveCSS('backdrop-filter', 'blur(12px)')
  await expect(sent).toHaveCSS('background-color', /0\.7\)/u)
  await expect(sent).toHaveCSS('border-bottom-right-radius', '2px')
  await expect(sent).toHaveCSS('border-bottom-left-radius', '17px')
  expect(
    await sent.evaluate((bubble) => {
      const bounds = bubble.getBoundingClientRect()
      const y = (bounds.top + bounds.bottom) / 2
      const gap = document.elementFromPoint(bounds.left - 12, y)
      return {
        bubbleReceivesTouch: bubble.contains(document.elementFromPoint(bounds.left + 10, y)),
        gapScrollsHistory: gap?.closest('[role="log"]') === bubble.closest('[role="log"]'),
      }
    }),
  ).toEqual({bubbleReceivesTouch: true, gapScrollsHistory: true})
  await expect(progress).toHaveCSS('border-bottom-left-radius', '2px')
  await expect(progress).toHaveCSS('border-bottom-right-radius', '17px')
  await publish(page, {frame: {text: '같이 갈 곳을 생각하고 있어요.', type: 'text'}})
  await expect(progress.getByRole('region', {name: '생성 중인 캐릭터 응답'})).toHaveText(
    '같이 갈 곳을 생각하고 있어요.',
  )
  const cancel = progress.getByRole('button', {name: '답변 취소'})
  await expect(cancel).toHaveText('')
  await expect(cancel.locator('[data-speech-loading-ring]')).toBeVisible()
  await expect(cancel.locator('svg:not([data-speech-loading-ring])')).toBeVisible()
  await cancel.click()
  await expect(history.getByRole('status')).toHaveCount(0)
  await expect(composer).toHaveValue('오늘 뭐 할까?')

  await send.click()
  await expect(progress.getByRole('status')).toHaveText('생각중 ...')
  await publish(page, {text: '같이 산책할까요?'})
  await expect(history.getByRole('region', {name: '캐릭터 응답'})).toHaveText('같이 산책할까요?')
  const reply = history.getByRole('listitem').last()
  await expect(reply).toHaveCSS('backdrop-filter', 'blur(12px)')
  await expect(reply).toHaveCSS('background-color', /0\.66\)/u)
  await expect(reply).toHaveCSS('border-bottom-left-radius', '2px')
  await expect(reply).toHaveCSS('border-bottom-right-radius', '17px')
  await expect(history.getByRole('status')).toHaveCount(0)

  await page.getByRole('button', {exact: true, name: '설정'}).click()
  const settings = page.getByRole('dialog', {name: '설정'})
  await expect(settings).toHaveCSS('backdrop-filter', 'blur(12px)')
  await expect(settings).toHaveCSS('background-color', /0\.81\)/u)
  await settings.getByRole('button', {name: '화면 편집'}).click()
  await settings.getByText('다크', {exact: true}).click()
  await expect(settings).toHaveCSS('backdrop-filter', 'blur(12px)')
  await expect(settings).toHaveCSS('background-color', /0\.82\)/u)
  await settings.getByRole('button', {exact: true, name: '닫기'}).click()
  await expect(defaultShape).toHaveCSS('background-color', /0\.72\)/u)
  await expect(sent).toHaveCSS('background-color', /0\.72\)/u)
  await expect(reply).toHaveCSS('background-color', /0\.7\)/u)
})

test('caps the conversation width on a wide display while the character fills the stage', async ({
  page,
}) => {
  await page.setViewportSize({height: 832, width: 750})
  await mockConversation(page, false)
  await page.goto('/')
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const history = page.getByRole('log', {name: '대화 기록'})
  await composer.fill('이전에 있었던 일을 같이 자세히 이야기해요. '.repeat(12))
  await page.getByRole('button', {name: '보내기'}).click()
  await expect(history.getByRole('status')).toHaveText('생각중 ...')
  await publish(page, {text: '오늘 나눈 이야기가 생각나면 다음에 다시 한번 얘기해요. '.repeat(12)})
  const bubbles = history.getByRole('listitem')
  await expect(bubbles).toHaveCount(2)
  const bounds = await Promise.all((await bubbles.all()).map((bubble) => bubble.boundingBox()))
  for (const bubble of bounds) {
    expect(bubble!.width).toBeLessThanOrEqual(435)
  }
  const lane = (await page.getByRole('complementary', {name: '캐릭터 대화'}).boundingBox())!
  expect(lane.x + lane.width / 2).toBeCloseTo(375, 0)
  expect((await page.getByRole('region', {name: 'Ash 캐릭터'}).boundingBox())!.width).toBe(750)
})

test('starts the microphone without focusing the message field while a reply is pending', async ({
  page,
}) => {
  await mockConversation(page, false)
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => {
      document.documentElement.dataset.microphoneRequested = 'true'
      return new Promise<MediaStream>((resolve) => {
        globalThis.addEventListener('fixture-microphone-ready', () => resolve(new MediaStream()), {
          once: true,
        })
      })
    }
  })
  await page.goto('/')
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const history = page.getByRole('log', {name: '대화 기록'})
  await composer.fill('안녕')
  await page.getByRole('button', {name: '보내기'}).click()
  await expect(history.getByRole('status')).toHaveText('생각중 ...')
  await page.getByRole('button', {name: '답변 중단하고 말하기'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-microphone-requested', 'true')
  await expect(composer).not.toBeFocused()
  await expect(history.getByRole('status')).toHaveCount(0)
  await page.getByRole('button', {name: '연속 대화 종료'}).click()
  await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-microphone-ready')))
  await expect(composer).not.toBeFocused()
})

test('ends continuous listening on background and releases a late microphone grant', async ({
  page,
}) => {
  await mockConversation(page, false)
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => {
      document.documentElement.dataset.requestedMicrophone = 'true'
      return new Promise<MediaStream>((resolve) => {
        globalThis.addEventListener(
          'fixture-grant-microphone',
          () => {
            const context = new AudioContext()
            const {stream} = context.createMediaStreamDestination()
            const [track] = stream.getTracks()
            const stop = track!.stop.bind(track)
            track!.stop = () => {
              stop()
              document.documentElement.dataset.releasedMicrophone = 'true'
              void context.close()
            }
            resolve(stream)
          },
          {once: true},
        )
      })
    }
  })
  await page.goto('/')
  const root = page.locator('html')
  const mic = page.getByRole('button', {name: '연속 대화 시작'})
  await mic.click()
  await expect(root).toHaveAttribute('data-requested-microphone', 'true')
  const activity = (foreground: boolean, visible: boolean) =>
    page.evaluate(
      (state) => {
        document.documentElement.dataset.androidForeground = String(state.foreground)
        document.documentElement.dataset.androidActivityVisible = String(state.visible)
        globalThis.dispatchEvent(new Event('poffo-foreground'))
      },
      {foreground, visible},
    )
  await activity(false, true)
  await expect(page.getByRole('button', {name: '연속 대화 종료'})).toBeVisible()
  await activity(false, false)
  await expect(mic).toBeVisible()
  await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-grant-microphone')))
  await expect(root).toHaveAttribute('data-released-microphone', 'true')
  await activity(true, true)
  await expect(mic).toBeVisible()
})

const mockCloudVoice = (page: Page, hold = false) =>
  page.addInitScript((holdFirst) => {
    let holdSynthesis = holdFirst
    let turn = 0
    const generation = crypto.randomUUID()
    type RejectSynthesis = (cause: string) => void
    type CancelReply = () => void
    const pending = new Map<string, RejectSynthesis>()
    const pendingReplies = new Map<string, CancelReply>()
    const archivedSamples = new Map<string, number>()
    const root = () => document.documentElement
    const pcm = (sample: number) => new Int16Array(4_800).fill(sample).buffer
    const reply = ({emotions, requestId, updates}: MockReplyRequest) =>
      new Promise<Partial<ConversationReply>>((resolve, reject) => {
        const channel = new BroadcastChannel('companion-model-test')
        const close = () => {
          channel.close()
          pendingReplies.delete(requestId)
        }
        pendingReplies.set(requestId, () => {
          close()
          reject(new DOMException('Cancelled', 'AbortError'))
        })
        channel.postMessage({emotions})
        channel.onmessage = ({data}: MessageEvent<{frame?: ReplyFrame; text?: string}>) => {
          if (data.frame !== undefined) {
            updates.onmessage(data.frame)
            return
          }
          if (data.text === undefined) {
            return
          }
          close()
          archivedSamples.set(requestId, data.text.includes('첫 번째') ? 4_096 : 8_192)
          updates.onmessage({ok: false, type: 'voice-end'})
          resolve(data)
        }
      })
    Object.assign(globalThis, {
      __TAURI_INTERNALS__: {
        async invoke(
          command: string,
          args: MockReplyRequest & {
            clipId?: string
            narrate?: boolean
            operation?: {action: string}
            text: string
          },
        ) {
          switch (command) {
            case 'companion_account':
              return {email: 'test@example.test'}
            case 'companion_conversation':
              if (args.operation?.action === 'open') {
                return {
                  context: [],
                  generation,
                  nextCursor: null,
                  summary: null,
                  through: null,
                  turns: [],
                }
              }
              turn += 1
              return {id: String(turn)}
            case 'companion_reply':
              root().dataset.narrate = String(args.narrate === true)
              return reply(args)
            case 'companion_replay_voice': {
              const sample = archivedSamples.get(args.clipId ?? '') ?? 8_192
              const cached = btoa(String.fromCharCode(...new Uint8Array(pcm(sample))))
              args.updates.onmessage({pcm: cached, segment: 0, sequence: 0, type: 'voice'})
              args.updates.onmessage({ok: true, type: 'voice-end'})
              return undefined
            }
            case 'companion_cloud_voice':
              root().dataset.synthesisEvent = 'generate'
              globalThis.dispatchEvent(new CustomEvent('fixture-synthesized', {detail: args.text}))
              if (holdSynthesis) {
                holdSynthesis = false
                return new Promise<ArrayBuffer>((_resolve, reject) => {
                  pending.set(args.requestId, reject)
                })
              }
              return pcm(args.text.includes('첫 번째') ? 4_096 : 8_192)
            case 'companion_cancel':
              pendingReplies.get(args.requestId)?.()
              if (pending.has(args.requestId)) {
                root().dataset.synthesisEvent = 'cancel'
                pending.get(args.requestId)?.('cancelled')
                pending.delete(args.requestId)
              }
              return undefined
            default:
              return undefined
          }
        },
        transformCallback: () => 1,
      },
      isTauri: true,
    })
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function recordCloudReply(...args) {
      if (this.buffer?.getChannelData(0)[0] === 0.25) {
        root().dataset.voicePlayed = 'true'
      }
      return start.apply(this, args)
    }
  }, hold)

test('plays streamed Fish Audio before the chat reply is finished', async ({page}) => {
  await mockCloudVoice(page)
  await page.goto('/')
  await page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'}).fill('한국어로 인사해 줘')
  await page.getByRole('button', {name: '보내기'}).click()
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-narrate', 'true')
  await page.evaluate(() => {
    const channel = new BroadcastChannel('companion-model-test')
    const samples = new Int16Array(4_800).fill(8_192)
    const pcm = btoa(String.fromCharCode(...new Uint8Array(samples.buffer)))
    channel.postMessage({frame: {segment: {emotion: null, text: '안녕하세요!'}, type: 'segment'}})
    channel.postMessage({frame: {pcm, segment: 0, sequence: 0, type: 'voice'}})
    channel.postMessage({frame: {ok: true, type: 'voice-end'}})
    channel.close()
  })
  await expect(root).toHaveAttribute('data-voice-played', 'true')
  await expect(page.getByRole('region', {exact: true, name: '생성 중인 캐릭터 응답'})).toHaveText(
    '안녕하세요!',
  )
  await expect(root).not.toHaveAttribute('data-synthesis-event', 'generate')
  await publish(page, {text: '안녕하세요!'})
  await expect(page.getByRole('region', {exact: true, name: '캐릭터 응답'})).toHaveText(
    '안녕하세요!',
  )
})

test('reuses archived audio and never retries synthesis after a PO limit', async ({page}) => {
  let turn: ArchivedTurn | undefined
  let fishRequests = 0
  let replayRequests = 0
  let requestedVoice: string | undefined
  const dohyeon = 'cff0c8ef-c461-46f9-b05b-a13e3d31443c'
  const generation = '4f23d9ef-d747-488e-a745-3eb2f8656f4d'
  await page.exposeFunction('readTestAudioArchive', () => {
    const turns = turn === undefined ? [] : [turn]
    return {context: turns, generation, nextCursor: null, summary: null, through: null, turns}
  })
  await page.exposeFunction('saveTestAudioTurn', (draft: Omit<ArchivedTurn, 'id'>) => {
    turn = {...draft, id: '1'}
    return {id: turn.id}
  })
  await page.exposeFunction('countTestSynthesis', () => {
    fishRequests += 1
  })
  await page.exposeFunction('readTestStoredAudio', (clipId: string, voiceProfileId?: string) => {
    expect(clipId).toBe(turn?.answer.voiceClipId)
    requestedVoice = voiceProfileId
    replayRequests += 1
    return replayRequests
  })
  await page.addInitScript((voiceId) => {
    const fixture = globalThis as typeof globalThis & {
      readonly readTestAudioArchive: () => Promise<unknown>
      readonly saveTestAudioTurn: (draft: unknown) => Promise<unknown>
      readonly countTestSynthesis: () => Promise<void>
      readonly readTestStoredAudio: (clipId: string, voiceProfileId?: string) => Promise<number>
    }
    const reply = {text: '서버에 보관된 목소리예요.'}
    const wave = new Int16Array(2_400).fill(8_192).buffer
    const pcm = btoa(String.fromCharCode(...new Uint8Array(wave)))
    const stream = (updates: {onmessage: (frame: ReplyFrame) => void}) => {
      updates.onmessage({reply, type: 'complete'})
      updates.onmessage({pcm, segment: 0, sequence: 0, type: 'voice'})
      updates.onmessage({ok: true, type: 'voice-end'})
      return reply
    }
    Object.assign(globalThis, {
      __TAURI_INTERNALS__: {
        async invoke(
          command: string,
          args: {
            clipId: string
            operation: {action: string; body: {turn: unknown}}
            updates: {onmessage: (frame: ReplyFrame) => void}
            voiceProfileId?: string
          },
        ) {
          switch (command) {
            case 'companion_account':
              return {email: 'voice-archive@example.test'}
            case 'companion_voice_catalog':
              return {defaultVoiceProfileId: null, voices: [{id: voiceId, name: '도현'}]}
            case 'companion_conversation':
              return args.operation.action === 'open'
                ? fixture.readTestAudioArchive()
                : fixture.saveTestAudioTurn(args.operation.body.turn)
            case 'companion_reply':
              await fixture.countTestSynthesis()
              return stream(args.updates)
            case 'companion_replay_voice':
              const replay = await fixture.readTestStoredAudio(args.clipId, args.voiceProfileId)
              if (replay === 1) {
                // oxlint-disable-next-line prefer-promise-reject-errors -- Tauri sends command errors as strings.
                return Promise.reject('voice-pending')
              }
              if (replay === 2) {
                args.updates.onmessage({ok: false, reason: 'po_exhausted', type: 'voice-end'})
                return reply
              }
              return stream(args.updates)
            case 'companion_cloud_voice':
              await fixture.countTestSynthesis()
              return wave
            default:
              return undefined
          }
        },
        transformCallback: () => 1,
      },
      isTauri: true,
    })
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function recordArchivedVoice(...args) {
      if (this.buffer?.getChannelData(0)[0] === 0.25) {
        document.documentElement.dataset.archivedVoicePlayed = 'true'
      }
      return start.apply(this, args)
    }
  }, dohyeon)

  await page.goto('/')
  await page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'}).fill('인사해 줘')
  await page.getByRole('button', {name: '보내기'}).click()
  const root = page.locator('html')
  const reply = page.getByRole('region', {exact: true, name: '캐릭터 응답'})
  await expect(reply).toHaveText('서버에 보관된 목소리예요.')
  await expect(root).toHaveAttribute('data-archived-voice-played', 'true')
  expect(turn?.answer.voiceClipId).toBeTruthy()
  expect(fishRequests).toBe(1)

  await page.reload()
  await expect(reply).toHaveText('서버에 보관된 목소리예요.')
  await expect(root).not.toHaveAttribute('data-archived-voice-played', 'true')
  await reply.getByRole('button', {name: '음성 재생'}).click()
  await expect(page.getByRole('alert')).toHaveText(
    '이 답변의 음성을 만드는 중이에요. 잠시 후 다시 눌러 주세요.',
  )
  expect(fishRequests).toBe(1)
  await reply.getByRole('button', {name: '음성 재생'}).click()
  await expect(page.getByRole('alert')).toHaveText('남은 PO가 부족해 음성을 만들 수 없어요.')
  expect(fishRequests).toBe(1)
  await reply.getByRole('button', {name: '음성 재생'}).click()
  await expect(root).toHaveAttribute('data-archived-voice-played', 'true')
  expect(replayRequests).toBe(3)
  expect(fishRequests).toBe(1)

  const chooseVoice = async (label: string) => {
    await page.getByRole('button', {exact: true, name: '설정'}).click()
    await page.getByText('음성', {exact: true}).click()
    await page.getByRole('combobox', {name: '목소리'}).click()
    await page.getByRole('option', {exact: true, name: label}).click()
    await page.getByRole('button', {exact: true, name: '닫기'}).click()
  }
  await chooseVoice('도현')
  await reply.getByRole('button', {name: '음성 재생'}).click()
  await expect.poll(() => replayRequests).toBe(4)
  expect(requestedVoice).toBe(dohyeon)
  await chooseVoice('기본 · 루미')
  await reply.getByRole('button', {name: '음성 재생'}).click()
  await expect.poll(() => replayRequests).toBe(5)
  expect(requestedVoice).toBeUndefined()
})

test('uses cloud for a legacy device preference without auto-reading when voice is off', async ({
  page,
}) => {
  await mockConversation(page, false)
  await page.goto('/')
  await page
    .getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
    .fill('예전에 기기에서 실행하던 대화')
  await page.getByRole('button', {name: '보내기'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-narrate', 'false')
  await publish(page, {text: '클라우드에서 받은 답변입니다.'})
  await expect(page.getByRole('region', {exact: true, name: '캐릭터 응답'})).toHaveText(
    '클라우드에서 받은 답변입니다.',
  )
  await expect(page.locator('html')).not.toHaveAttribute('data-synthesis-event', 'generate')
})

test('automatically reads the reply to a microphone turn and then listens again', async ({
  page,
}) => {
  await mockCloudVoice(page)
  await page.route('**/__fixture-microphone.mp3', (route) =>
    route.fulfill({
      path: fileURLToPath(
        new URL('../../wallpaper-web/public/speech/greeting/audio.mp3', import.meta.url),
      ),
    }),
  )
  await page.route(/\/assets\/transcription-worker-[\w-]+\.js$/u, (route) =>
    route.fulfill({
      body: "onmessage = ({data}) => postMessage({text: data.length > 0 ? '마이크로 인사해요' : null})",
      contentType: 'application/javascript',
    }),
  )
  await page.addInitScript(() => {
    let captures = 0
    navigator.mediaDevices.getUserMedia = async () => {
      captures += 1
      document.documentElement.dataset.captures = String(captures)
      const context = new AudioContext()
      const destination = context.createMediaStreamDestination()
      const track = destination.stream.getAudioTracks()[0]
      const stop = track.stop.bind(track)
      track.stop = () => {
        stop()
        void context.close()
      }
      if (captures === 1) {
        const source = context.createBufferSource()
        source.buffer = await context.decodeAudioData(
          await (await fetch('/__fixture-microphone.mp3')).arrayBuffer(),
        )
        source.connect(destination)
        await context.resume()
        const recording = new MutationObserver(() => {
          if (document.querySelector('button[title^="듣는 중"]') !== null) {
            recording.disconnect()
            source.start(0, 0, 3.5)
          }
        })
        recording.observe(document, {attributeFilter: ['title'], attributes: true, subtree: true})
        track.addEventListener('ended', () => recording.disconnect(), {once: true})
      }
      return destination.stream
    }
  })
  await page.goto('/')
  await page.getByRole('button', {name: '연속 대화 시작'}).click()
  const log = page.getByRole('log', {name: '대화 기록'})
  await expect(log.getByRole('region', {name: '내 메시지'})).toHaveText('마이크로 인사해요', {
    timeout: 12_000,
  })
  await expect(log.getByRole('status')).toHaveText('생각중 ...')
  await expect(page.locator('html')).toHaveAttribute('data-captures', '1')
  await publish(page, {text: '마이크로 보내도 답변을 읽어요.'})
  await expect(log.getByRole('region', {name: '캐릭터 응답'})).toHaveText(
    '마이크로 보내도 답변을 읽어요.',
  )
  await expect(page.locator('html')).toHaveAttribute('data-voice-played', 'true')
  await expect(page.locator('html')).toHaveAttribute('data-captures', '2')
  await page.getByRole('button', {name: '연속 대화 종료'}).click()
})

test('cancels pending speech synthesis without removing the reply and allows replay', async ({
  page,
}) => {
  await mockCloudVoice(page, true)
  await page.goto('/')
  await page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'}).fill('음성을 읽어줘')
  await page.getByRole('button', {name: '보내기'}).click()
  const log = page.getByRole('log', {name: '대화 기록'})
  await expect(log.getByRole('status')).toHaveText('생각중 ...')
  await publish(page, {text: '취소해도 글은 말풍선에 남아요.'})
  const reply = log.getByRole('region', {name: '캐릭터 응답'})
  await expect(page.locator('html')).toHaveAttribute('data-synthesis-event', 'generate')
  const cancel = reply.getByRole('button', {name: '음성 생성 취소'})
  await expect(cancel.locator('[data-speech-loading-ring]')).toBeVisible()
  await cancel.click()
  await expect(page.locator('html')).toHaveAttribute('data-synthesis-event', 'cancel')
  await expect(page.locator('html')).not.toHaveAttribute('data-voice-played', 'true')
  await expect(reply).toHaveText('취소해도 글은 말풍선에 남아요.')
  await expect(reply.locator('[data-speech-loading-ring]')).toHaveCount(0)
  await reply.getByRole('button', {name: '음성 재생'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-voice-played', 'true')
})

test('keeps an inline voice button on earlier and latest answers', async ({page}) => {
  await mockCloudVoice(page)
  await page.addInitScript(() => {
    const mark = document.createElement('meta')
    mark.name = 'played-audio'
    const highlighted = document.createElement('meta')
    highlighted.name = 'readout-sentences'
    const synthesis = document.createElement('meta')
    synthesis.name = 'synthesized-sentences'
    globalThis.addEventListener('fixture-synthesized', (event) => {
      synthesis.content += `|${String((event as CustomEvent<string>).detail)}`
      document.head.append(synthesis)
    })
    const register = CSS.highlights.set.bind(CSS.highlights)
    CSS.highlights.set = (name, ranges) => {
      if (name === 'companion-reading') {
        highlighted.content += `|${Array.from(ranges, (range) => String(range))
          .join('')
          .replace(/\s+/gu, '')}`
        document.head.append(highlighted)
      }
      return register(name, ranges)
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function recordPlayback(...args) {
      mark.content = String(this.buffer?.getChannelData(0)[0])
      mark.dataset.plays = String(Number(mark.dataset.plays ?? '0') + 1)
      document.head.append(mark)
      return start.apply(this, args)
    }
  })
  await page.goto('/')
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const history = page.getByRole('log', {name: '대화 기록'})
  const reply = history.getByRole('region', {name: '캐릭터 응답'})
  const startReply = async () => {
    await composer.fill('오늘 뭐 할까?')
    await page.getByRole('button', {name: '보내기'}).click()
    await expect(history.getByRole('status')).toHaveText('생각중 ...')
  }
  const answerWith = async (text: string, displayed = text.trim()) => {
    await publish(page, {text})
    await expect(reply.last()).toHaveText(displayed)
  }
  await startReply()
  await answerWith(
    '**첫 번째** 답장이에요. 이제 읽어드릴게요.',
    '첫 번째 답장이에요. 이제 읽어드릴게요.',
  )
  const highlighted = page.locator('meta[name="readout-sentences"]')
  const firstPlayback = '|첫번째답장이에요.이제읽어드릴게요.'
  const synthesized = page.locator('meta[name="synthesized-sentences"]')
  await expect(synthesized).toHaveAttribute('content', '|첫 번째 답장이에요. 이제 읽어드릴게요.')
  await expect(highlighted).toHaveAttribute('content', firstPlayback)
  await startReply()
  const voiceAction = reply.first().getByRole('button', {name: '음성 재생'})
  const cancel = history.getByRole('button', {name: '답변 취소'})
  const voiceSize = (await voiceAction.boundingBox())!
  const cancelSize = (await cancel.boundingBox())!
  expect({height: cancelSize.height, width: cancelSize.width}).toEqual({
    height: voiceSize.height,
    width: voiceSize.width,
  })
  await expect(cancel).toHaveCSS('border-radius', '9999px')
  await answerWith('두 번째 답장입니다. '.repeat(8))
  const lastLine = reply.last().locator('p').last()
  const earlier = reply.first().getByRole('button', {name: '음성 재생'})
  const played = page.locator('meta[name="played-audio"]')
  const button = lastLine.getByRole('button', {name: /음성 (재생|일시정지)/u})
  await expect(button).toBeVisible()
  expect(
    await lastLine.evaluate(
      (line) => getComputedStyle(line, '::highlight(companion-reading)').textDecorationLine,
    ),
  ).toBe('underline')
  await expect(earlier).toHaveCount(1)
  await expect(page.getByRole('button', {name: /음성 (재생|일시정지)/u})).toHaveCount(2)
  await expect(button).toHaveCSS('border-radius', '9999px')
  const sameLine = await lastLine.evaluate((paragraph) => {
    const text = paragraph.firstChild
    const control = paragraph.querySelector('button')
    if (text === null || control === null || text.nodeType !== Node.TEXT_NODE) {
      return false
    }
    const range = paragraph.ownerDocument.createRange()
    const length = text.textContent?.trimEnd().length ?? 0
    range.setStart(text, length - 1)
    range.setEnd(text, length)
    const lastCharacter = range.getBoundingClientRect()
    const controlBounds = control.getBoundingClientRect()
    const center = (controlBounds.top + controlBounds.bottom) / 2
    return center >= lastCharacter.top && center <= lastCharacter.bottom
  })
  expect(sameLine).toBe(true)
  await expect(played).toHaveAttribute('content', '0.25')
  const playbackBeforeReplay = await played.getAttribute('data-plays')
  await earlier.click()
  await expect
    .poll(async () => Number(await played.getAttribute('data-plays')))
    .toBeGreaterThan(Number(playbackBeforeReplay))
  await expect(played).toHaveAttribute('content', '0.125')
  await expect.poll(() => page.evaluate(() => CSS.highlights.has('companion-reading'))).toBe(false)

  await startReply()
  const limitSentence = `${'길'.repeat(68)}.`
  await answerWith(`네! ${limitSentence}`)
  await expect(synthesized).toHaveAttribute('content', new RegExp(`\\|네! ${limitSentence}$`, 'u'))

  await startReply()
  const longSentence = `${'길'.repeat(70)}.`
  await answerWith(`네! ${longSentence}`)
  await expect(synthesized).toHaveAttribute('content', new RegExp(`\\|네!\\|${longSentence}$`, 'u'))

  await startReply()
  const segments = [
    {emotion: 'ash:excited', text: '좋네요!'},
    {emotion: null, text: '결과는 목록에서 확인해 주세요.'},
  ]
  const text = segments.map((segment) => segment.text).join(' ')
  await publish(page, {segments, text})
  await expect(reply.last()).toHaveText(text)
  await expect(synthesized).toHaveAttribute(
    'content',
    /\|좋네요!\|결과는 목록에서 확인해 주세요\.$/u,
  )
  await expect(highlighted).toHaveAttribute('content', /\|좋네요!\|결과는목록에서확인해주세요\.$/u)

  const synthesisBeforeReplay = await synthesized.getAttribute('content')
  await earlier.click()
  await expect(played).toHaveAttribute('content', '0.125')
  await expect(synthesized).toHaveAttribute('content', synthesisBeforeReplay ?? '')
})
