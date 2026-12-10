import {
  useSpeechLipSync,
  type UseSpeechLipSyncProps,
} from '@winter-love/poffo-player/lipsync/use-speech-lipsync'
import {useVoice, type UseVoiceProps} from '@winter-love/voice-readout/use-voice'
import {speechLipSyncSource} from '@winter-love/wallpaper/settings/library-model'
import {createCompanionVoiceClient} from './client'
import {DEFAULT_POFFO_VOICE} from '@winter-love/wallpaper/settings/voice'
import {getSupertonicModel} from '@winter-love/supertonic/model'

const segmentation = {
  sentenceBySentence: true,
  shortSegmentMerge: {
    maximumCharacters: getSupertonicModel(DEFAULT_POFFO_VOICE.model).speechPolicy.recommendedLength,
    minimumSpokenCharacters: 10,
  },
} as const

interface UseCompanionVoiceProps extends Pick<UseVoiceProps, 'message' | 'speech'> {
  readonly widgetId: UseSpeechLipSyncProps['widgetId']
}

export const useCompanionVoice = (props: UseCompanionVoiceProps) => {
  const lipsync = useSpeechLipSync({
    message: props.message,
    source: () => speechLipSyncSource(props.speech()),
    widgetId: props.widgetId,
  })
  const voice = useVoice(
    {...props, ...segmentation, onShape: lipsync.audioShape},
    createCompanionVoiceClient,
  )
  return {...voice, selected: props.message}
}
