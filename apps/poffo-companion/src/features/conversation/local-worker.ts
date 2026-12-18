import type {ConversationHistory, ConversationSummary} from '@winter-love/character-conversation'
import {type DeviceMessage, type DeviceModel, prepareModel} from './device-model'
import {THINKING_NOTICE} from './notice'
import {
  type EmotionOption,
  narrationInstruction,
  readNarratedReply,
} from '../../../../poffo/src/companion/narrated-reply'
import {COMPANION_DEVICE_CHAT_MAXIMUM_MESSAGES} from '../../../../poffo/src/companion/chat-limits'
import {
  COMPACTION_THRESHOLD,
  conversationSummaryPrompt,
  previousConversation,
  readConversationSummary,
  selectSummaryPrefix,
} from '../../../../poffo/src/companion/conversation-context'
import type {
  DeviceReplyRequest,
  DeviceRequest,
  DeviceSummaryRequest,
  DeviceSummaryResponse,
} from './types'

const MAXIMUM_PROMPT_TOKENS = 1536
const MAXIMUM_NARRATED_PROMPT_TOKENS = 1440
const DEVICE_DESCRIPTION_LENGTH = 80
const DEVICE_EXAMPLE_LENGTH = 40
let model: DeviceModel | undefined
interface RunningSummary {
  readonly controller: AbortController
  readonly done: Promise<void>
  readonly id: number
}
let runningSummary: RunningSummary | undefined

const conversationPrompt = (
  {messages, summary}: ConversationHistory,
  instruction?: string,
): DeviceMessage[] => [
  ...(instruction === undefined ? [] : [{content: instruction, role: 'system'} as const]),
  ...previousConversation(summary),
  ...messages,
]

const fitConversation = (
  device: DeviceModel,
  history: ConversationHistory,
  instruction?: string,
): DeviceMessage[] | null => {
  const {messages, summary} = history
  const maximum = instruction === undefined ? MAXIMUM_PROMPT_TOKENS : MAXIMUM_NARRATED_PROMPT_TOKENS
  const oldest = Math.max(0, messages.length - COMPANION_DEVICE_CHAT_MAXIMUM_MESSAGES)
  for (let start = oldest; start < messages.length; start += 2) {
    const input = conversationPrompt({messages: messages.slice(start), summary}, instruction)
    if (device.countTokens(input) <= maximum) {
      return input
    }
  }
  return null
}

const narrationPrompts = (emotions: readonly EmotionOption[]) => {
  const descriptions = emotions.map(({description, id}) => ({
    description: description.slice(0, DEVICE_DESCRIPTION_LENGTH),
    id,
  }))
  const examples = descriptions.map((option, index) => ({
    ...option,
    avoid: emotions[index]?.avoid?.split('\n', 1)[0]?.slice(0, DEVICE_EXAMPLE_LENGTH),
    examples: emotions[index]?.examples?.split('\n', 1)[0]?.slice(0, DEVICE_EXAMPLE_LENGTH),
  }))
  return {
    descriptions: narrationInstruction(descriptions),
    examples: narrationInstruction(examples),
  }
}

const generateReply = async (
  device: DeviceModel,
  {emotions, messages, summary}: DeviceReplyRequest,
) => {
  const history = {messages, summary}
  if (emotions.length > 0) {
    const prompts = narrationPrompts(emotions)
    const input =
      fitConversation(device, history, prompts.examples) ??
      fitConversation(device, history, prompts.descriptions)
    if (input !== null) {
      const answer = readNarratedReply(await device.generate(input, true), emotions)
      if (answer !== undefined) {
        return answer
      }
    }
  }
  const input = fitConversation(device, history)
  return input === null
    ? {error: '기기 모델에 보낼 메시지가 너무 길어요.'}
    : {text: await device.generate(input)}
}

const summarize = async (
  device: DeviceModel,
  {emotions, messages, summary}: DeviceSummaryRequest,
  signal: AbortSignal,
): Promise<ConversationSummary | undefined> => {
  const instruction = emotions.length === 0 ? undefined : narrationPrompts(emotions).examples
  const maximum = instruction === undefined ? MAXIMUM_PROMPT_TOKENS : MAXIMUM_NARRATED_PROMPT_TOKENS
  if (
    messages.length + 1 < COMPANION_DEVICE_CHAT_MAXIMUM_MESSAGES * COMPACTION_THRESHOLD &&
    device.countTokens(conversationPrompt({messages, summary}, instruction)) <
      maximum * COMPACTION_THRESHOLD
  ) {
    return undefined
  }
  const prefix = selectSummaryPrefix(
    messages.length,
    (count) => conversationSummaryPrompt(messages.slice(0, count), summary),
    (input) => device.countTokens(input) <= MAXIMUM_PROMPT_TOKENS,
  )
  if (prefix === undefined) {
    return undefined
  }
  const text = readConversationSummary(await device.summarize(prefix.input, signal))
  return text === undefined ? undefined : {messageCount: prefix.messageCount, text}
}

const startSummary = ({id, ...request}: DeviceSummaryRequest) => {
  const device = model
  const controller = new AbortController()
  const publish = (result?: ConversationSummary) => {
    if (!controller.signal.aborted) {
      globalThis.postMessage({id, result, type: 'summary'} satisfies DeviceSummaryResponse)
    }
  }
  if (device === undefined || runningSummary !== undefined) {
    publish()
    return
  }
  const done = summarize(device, {id, ...request}, controller.signal)
    .then(publish, (cause: unknown) => {
      if (!controller.signal.aborted) {
        console.warn('Device conversation compression failed', cause)
        publish()
      }
    })
    .finally(() => {
      runningSummary = undefined
    })
  runningSummary = {controller, done, id}
}

const reply = async (request: DeviceReplyRequest) => {
  try {
    const summary = runningSummary
    if (summary !== undefined) {
      summary.controller.abort()
      await summary.done
    }
    model ??= await prepareModel((percentage) => {
      globalThis.postMessage({notice: `모델 다운로드 ${percentage}%`})
    })
    globalThis.postMessage({notice: THINKING_NOTICE})
    globalThis.postMessage(await generateReply(model, request))
  } catch (cause) {
    console.warn('Companion device model failed', cause instanceof Error ? cause.stack : cause)
    globalThis.postMessage({
      error: '기기에서 모델을 실행하지 못했어요. 저장 공간을 확인하거나 클라우드를 사용해 주세요.',
    })
  }
}

globalThis.onmessage = ({data}: MessageEvent<DeviceRequest>) => {
  switch (data.type) {
    case 'reply':
      reply(data)
      break
    case 'summarize':
      startSummary(data)
      break
    case 'cancel-summary':
      if (runningSummary?.id === data.id) {
        runningSummary.controller.abort()
      }
      break
  }
}
