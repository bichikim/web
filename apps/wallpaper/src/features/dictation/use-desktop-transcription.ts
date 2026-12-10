import {onCleanup} from 'solid-js'
import type {TranscribeAudio} from '@winter-love/speech-input'
import {createDictationPreferences} from './preferences'
import type {transcribeAudio} from './transcribe-audio'

export const useDesktopTranscription = (recognizer: () => typeof transcribeAudio) => {
  const preferences = createDictationPreferences()
  onCleanup(preferences.close)
  return async (signal: AbortSignal): Promise<TranscribeAudio> => {
    const settings = await preferences.read()
    signal.throwIfAborted()
    return (input) => recognizer()({...settings, ...input})
  }
}
