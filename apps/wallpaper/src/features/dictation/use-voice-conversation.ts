import {
  useVoiceConversation as useSpeechConversation,
  type UseVoiceConversationProps,
} from '@winter-love/speech-input'
import {transcribeAudio} from './transcribe-audio'
import {useDesktopTranscription} from './use-desktop-transcription'

interface WallpaperVoiceConversationProps extends Omit<
  UseVoiceConversationProps,
  'prepareTranscription'
> {
  readonly transcribe?: typeof transcribeAudio
}

export const useVoiceConversation = (props: WallpaperVoiceConversationProps) =>
  useSpeechConversation({
    ...props,
    prepareTranscription: useDesktopTranscription(() => props.transcribe ?? transcribeAudio),
  })
