import type {CharacterConversationProvider} from '@winter-love/character-conversation'
import type {EmotionOption} from '../../../../poffo/src/companion/narrated-reply'
import type {DeviceReplyRequest, DeviceReplyResponse} from './types'

export const createLocalProvider = (
  readEmotions: () => readonly EmotionOption[],
): CharacterConversationProvider => {
  let worker: Worker | null = null
  const dispose = () => {
    worker?.terminate()
    worker = null
  }
  return {
    dispose,
    id: 'local',
    notice: '기기 모델 준비 중',
    reply(messages, signal, onStatus) {
      signal.throwIfAborted()
      const target =
        worker ?? new Worker(new URL('./local-worker.ts', import.meta.url), {type: 'module'})
      worker = target
      return new Promise((resolve, reject) => {
        const cleanup = () => {
          target.onmessage = null
          target.onerror = null
          signal.removeEventListener('abort', cancel)
        }
        const cancel = () => {
          cleanup()
          dispose()
          reject(signal.reason)
        }
        signal.addEventListener('abort', cancel, {once: true})
        target.onerror = () => {
          cleanup()
          dispose()
          reject(new Error('기기 모델을 실행하지 못했어요.'))
        }
        target.onmessage = (event: MessageEvent<DeviceReplyResponse>) => {
          const {error, notice, segments, text} = event.data
          if (notice !== undefined) {
            onStatus(notice)
            return
          }
          cleanup()
          if (text?.trim()) {
            resolve(segments === undefined ? text : {segments, text})
            return
          }
          dispose()
          reject(new Error(error ?? '답변을 만들지 못했어요.'))
        }
        target.postMessage({emotions: readEmotions(), messages} satisfies DeviceReplyRequest)
      })
    },
  }
}
