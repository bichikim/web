import {onCleanup} from 'solid-js'
import type {transcribeAudio} from '@apps/wallpaper/features/dictation/transcribe-audio'
import {createSpeechRecognizer} from '@pomo/features/speech-to-text/client'
import {RECOMMENDED_SPEECH_MODEL_ID} from '@pomo/features/speech-to-text/models'

export const useTranscription = (): typeof transcribeAudio => {
  let recognizer: ReturnType<typeof createSpeechRecognizer> | null = null
  const dispose = () => {
    recognizer?.dispose()
    recognizer = null
  }
  onCleanup(dispose)
  return async ({audio, signal}) => {
    signal.throwIfAborted()
    recognizer ??= createSpeechRecognizer({
      modelId: RECOMMENDED_SPEECH_MODEL_ID,
      onBackendChange: () => undefined,
      onProgress: () => undefined,
      preferredBackend: 'wasm',
    })
    signal.addEventListener('abort', dispose, {once: true})
    try {
      const result = await recognizer.transcribe({audio, language: 'ko'})
      signal.throwIfAborted()
      if (!result.ok) {
        dispose()
        throw new Error('기기에서 음성을 인식하지 못했어요. 모델을 다시 준비해 주세요.')
      }
      return result.value.text
    } finally {
      signal.removeEventListener('abort', dispose)
    }
  }
}
