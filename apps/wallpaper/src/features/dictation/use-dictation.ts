import {type UseDictationProps, useDictation as useSpeechDictation} from '@winter-love/speech-input'
import {transcribeAudio} from './transcribe-audio'
import {useDesktopTranscription} from './use-desktop-transcription'

interface WallpaperDictationProps extends Omit<UseDictationProps, 'transcribe'> {
  readonly transcribe?: typeof transcribeAudio
}

export const useDictation = (props: WallpaperDictationProps) => {
  const prepare = useDesktopTranscription(() => props.transcribe ?? transcribeAudio)
  return useSpeechDictation({
    ...props,
    transcribe: async (input) => {
      const recognize = await prepare(input.signal)
      return recognize(input)
    },
  })
}
