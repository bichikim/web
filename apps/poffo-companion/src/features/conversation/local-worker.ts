import type {ConversationMessage} from '@apps/wallpaper/features/inference/types'
import {type DeviceModel, prepareModel} from './device-model'

const MAXIMUM_PROMPT_TOKENS = 1536
let model: DeviceModel | undefined

const fitConversation = (
  device: DeviceModel,
  messages: ConversationMessage[],
): ConversationMessage[] | null => {
  if (device.countTokens(messages) <= MAXIMUM_PROMPT_TOKENS) {
    return messages
  }
  return messages.length > 2 ? fitConversation(device, messages.slice(2)) : null
}

globalThis.onmessage = async (event: MessageEvent<ConversationMessage[]>) => {
  try {
    model ??= await prepareModel((percentage) => {
      globalThis.postMessage({notice: `모델 다운로드 ${percentage}%`})
    })
    const messages = fitConversation(model, event.data)
    if (messages === null) {
      globalThis.postMessage({error: '기기 모델에 보낼 메시지가 너무 길어요.'})
      return
    }
    globalThis.postMessage({notice: '답변 생성 중'})
    const text = await model.generate(messages)
    globalThis.postMessage({text})
  } catch (cause) {
    console.warn('Companion device model failed', cause instanceof Error ? cause.stack : cause)
    globalThis.postMessage({
      error: '기기에서 모델을 실행하지 못했어요. 저장 공간을 확인하거나 클라우드를 사용해 주세요.',
    })
  }
}
