import type {ConversationMessage} from '@winter-love/character-conversation'
import {type DeviceMessage, type DeviceModel, prepareModel} from './device-model'
import {
  narrationInstruction,
  readNarratedReply,
} from '../../../../poffo/src/companion/narrated-reply'
import type {DeviceReplyRequest} from './types'

const MAXIMUM_PROMPT_TOKENS = 1536
const MAXIMUM_NARRATED_PROMPT_TOKENS = 1440
const DEVICE_DESCRIPTION_LENGTH = 80
const DEVICE_EXAMPLE_LENGTH = 40
let model: DeviceModel | undefined

const fitConversation = (
  device: DeviceModel,
  messages: readonly ConversationMessage[],
  instruction?: string,
): DeviceMessage[] | null => {
  const input: DeviceMessage[] =
    instruction === undefined
      ? [...messages]
      : [{content: instruction, role: 'system'}, ...messages]
  const maximum = instruction === undefined ? MAXIMUM_PROMPT_TOKENS : MAXIMUM_NARRATED_PROMPT_TOKENS
  if (device.countTokens(input) <= maximum) {
    return input
  }
  return messages.length > 2 ? fitConversation(device, messages.slice(2), instruction) : null
}

const generateReply = async (device: DeviceModel, {emotions, messages}: DeviceReplyRequest) => {
  if (emotions.length > 0) {
    const catalog = emotions.map(({description, id}) => ({
      description: description.slice(0, DEVICE_DESCRIPTION_LENGTH),
      id,
    }))
    const examples = catalog.map((option, index) => ({
      ...option,
      avoid: emotions[index]?.avoid?.split('\n', 1)[0]?.slice(0, DEVICE_EXAMPLE_LENGTH),
      examples: emotions[index]?.examples?.split('\n', 1)[0]?.slice(0, DEVICE_EXAMPLE_LENGTH),
    }))
    const input =
      fitConversation(device, messages, narrationInstruction(examples)) ??
      fitConversation(device, messages, narrationInstruction(catalog))
    if (input !== null) {
      const answer = readNarratedReply(await device.generate(input, true), emotions)
      if (answer !== undefined) {
        return answer
      }
    }
  }
  const input = fitConversation(device, messages)
  return input === null
    ? {error: '기기 모델에 보낼 메시지가 너무 길어요.'}
    : {text: await device.generate(input)}
}

globalThis.onmessage = async (event: MessageEvent<DeviceReplyRequest>) => {
  try {
    model ??= await prepareModel((percentage) => {
      globalThis.postMessage({notice: `모델 다운로드 ${percentage}%`})
    })
    globalThis.postMessage({notice: '답변 생성 중'})
    globalThis.postMessage(await generateReply(model, event.data))
  } catch (cause) {
    console.warn('Companion device model failed', cause instanceof Error ? cause.stack : cause)
    globalThis.postMessage({
      error: '기기에서 모델을 실행하지 못했어요. 저장 공간을 확인하거나 클라우드를 사용해 주세요.',
    })
  }
}
