import type {
  CharacterConversationProvider,
  ConversationHistory,
  ConversationSummary,
} from '@winter-love/character-conversation'
import type {EmotionOption} from '../../../../poffo/src/companion/narrated-reply'
import {RECENT_CONVERSATION_MESSAGES} from '../../../../poffo/src/companion/conversation-context'
import type {DeviceRequest, DeviceResponse} from './types'

export const createLocalProvider = (
  readEmotions: () => readonly EmotionOption[],
): CharacterConversationProvider => {
  let worker: Worker | null = null
  let sequence = 0
  let cancelSummary: (() => void) | undefined
  const dispose = () => {
    cancelSummary?.()
    worker?.terminate()
    worker = null
  }

  const summarize = (history: ConversationHistory, signal: AbortSignal) => {
    const target = worker
    if (
      target === null ||
      signal.aborted ||
      history.messages.length <= RECENT_CONVERSATION_MESSAGES
    ) {
      return Promise.resolve(undefined)
    }
    sequence += 1
    const id = sequence

    return new Promise<ConversationSummary | undefined>((resolve) => {
      const finish = (result?: ConversationSummary) => {
        target.removeEventListener('message', receive)
        target.removeEventListener('error', cancel)
        signal.removeEventListener('abort', cancel)
        cancelSummary = undefined
        resolve(result)
      }
      const receive = ({data}: MessageEvent<DeviceResponse>) => {
        if ('type' in data && data.id === id) {
          finish(data.result)
        }
      }
      const cancel = () => {
        finish()
        target.postMessage({id, type: 'cancel-summary'} satisfies DeviceRequest)
      }
      cancelSummary = cancel
      target.addEventListener('message', receive)
      target.addEventListener('error', cancel)
      signal.addEventListener('abort', cancel, {once: true})
      target.postMessage({
        emotions: readEmotions(),
        ...history,
        id,
        type: 'summarize',
      } satisfies DeviceRequest)
    })
  }

  return {
    dispose,
    id: 'local',
    notice: '기기 모델 준비 중',
    reply(messages, signal, onStatus, summary) {
      signal.throwIfAborted()
      cancelSummary?.()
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
        target.onmessage = ({data}: MessageEvent<DeviceResponse>) => {
          if ('type' in data) {
            return
          }
          const {error, notice, segments, text} = data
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
        target.postMessage({
          emotions: readEmotions(),
          messages,
          summary,
          type: 'reply',
        } satisfies DeviceRequest)
      })
    },
    summarize,
  }
}
