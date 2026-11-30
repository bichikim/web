import {createTransformersRuntime} from '@pomo/features/text-generation/transformers-runtime'
import type {TextGenerationMessage} from '@pomo/features/text-generation/runtime'

const MAXIMUM_PROMPT_TOKENS = 1536

const runtime = createTransformersRuntime({
  onProgress: (progress) => {
    globalThis.postMessage({notice: `모델 다운로드 ${Math.floor(progress.percentage)}%`})
  },
})

const fitConversation = async (
  messages: TextGenerationMessage[],
): Promise<TextGenerationMessage[] | null> => {
  if ((await runtime.countTokens(messages)) <= MAXIMUM_PROMPT_TOKENS) {
    return messages
  }
  return messages.length > 2 ? fitConversation(messages.slice(2)) : null
}

globalThis.onmessage = async (event: MessageEvent<readonly TextGenerationMessage[]>) => {
  try {
    await runtime.prepare('lfm-1.2b-qad')
    const messages = await fitConversation([...event.data])
    if (messages === null) {
      globalThis.postMessage({error: '기기 모델에 보낼 메시지가 너무 길어요.'})
      return
    }
    globalThis.postMessage({notice: '답변 생성 중'})
    const text = await runtime.generate({
      maximumTokens: 384,
      messages,
      noRepeatNgramSize: 0,
      repetitionPenalty: 1.1,
      temperature: 0.65,
      topK: 40,
      topP: 0.9,
    })
    globalThis.postMessage({text})
  } catch (cause) {
    console.warn('Companion device model failed', cause instanceof Error ? cause.stack : cause)
    globalThis.postMessage({
      error: '기기에서 모델을 실행하지 못했어요. 저장 공간을 확인하거나 클라우드를 사용해 주세요.',
    })
  }
}
