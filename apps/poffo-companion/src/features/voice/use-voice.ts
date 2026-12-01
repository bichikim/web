import {
  useSpeechLipSync,
  type UseSpeechLipSyncProps,
} from '@winter-love/poffo-player/lipsync/use-speech-lipsync'
import {useVoice, type UseVoiceProps} from '@winter-love/voice-readout/use-voice'
import {speechLipSyncSource} from '@winter-love/wallpaper/settings/library-model'
import {createCompanionVoiceClient} from './client'

interface UseCompanionVoiceProps extends Pick<UseVoiceProps, 'message' | 'speech'> {
  readonly widgetId: UseSpeechLipSyncProps['widgetId']
}

export const useCompanionVoice = (props: UseCompanionVoiceProps) => {
  const lipsync = useSpeechLipSync({
    message: props.message,
    source: () => speechLipSyncSource(props.speech()),
    widgetId: props.widgetId,
  })
  return useVoice({...props, onShape: lipsync.audioShape}, createCompanionVoiceClient)
}
