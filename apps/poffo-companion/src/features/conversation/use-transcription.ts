import {onCleanup} from 'solid-js'
import type {transcribeAudio} from '@apps/wallpaper/features/dictation/transcribe-audio'

const RECOGNITION_ERROR = '기기에서 음성을 인식하지 못했어요. 모델을 다시 준비해 주세요.'

export const useTranscription = (): typeof transcribeAudio => {
  let worker: Worker | undefined
  let cancelPending: ((reason: unknown) => void) | undefined
  const dispose = () => {
    worker?.terminate()
    worker = undefined
  }
  onCleanup(() => {
    cancelPending?.(new DOMException('Cancelled', 'AbortError'))
    dispose()
  })
  return async ({audio, signal}) => {
    signal.throwIfAborted()
    if (cancelPending !== undefined) {
      throw new Error('다른 음성을 인식하고 있어요.')
    }
    worker ??= new Worker(new URL('./transcription-worker.ts', import.meta.url), {
      name: 'companion-speech-to-text',
      type: 'module',
    })
    const target = worker
    const result = Promise.withResolvers<string>()
    const cleanup = () => {
      target.removeEventListener('message', receive)
      target.removeEventListener('error', fail)
      target.removeEventListener('messageerror', fail)
      signal.removeEventListener('abort', cancel)
      cancelPending = undefined
    }
    const reject = (reason: unknown) => {
      cleanup()
      dispose()
      result.reject(reason)
    }
    const cancel = () => reject(signal.reason)
    const fail = () => reject(new Error(RECOGNITION_ERROR))
    const receive = ({data}: MessageEvent<{readonly text: string | null}>) => {
      if (data.text === null) {
        fail()
        return
      }
      cleanup()
      result.resolve(data.text)
    }
    cancelPending = reject
    target.addEventListener('message', receive)
    target.addEventListener('error', fail)
    target.addEventListener('messageerror', fail)
    signal.addEventListener('abort', cancel, {once: true})
    try {
      const samples = audio.slice()
      target.postMessage(samples, [samples.buffer])
    } catch (error) {
      reject(error)
    }
    return result.promise
  }
}
