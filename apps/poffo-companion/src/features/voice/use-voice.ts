import {
  useSpeechLipSync,
  type UseSpeechLipSyncProps,
} from '@winter-love/poffo-player/lipsync/use-speech-lipsync'
import {useVoice, type UseVoiceProps} from '@winter-love/voice-readout/use-voice'
import {speechLipSyncSource} from '@winter-love/wallpaper/settings/library-model'
import {createCompanionVoiceClient} from './client'
import {replayStoredVoice} from './replay'
import type {EmotionOption} from '../../../../poffo/src/companion/narrated-reply'
const MAXIMUM_SPEECH_CHUNK_CHARACTERS = 72

export const COMPANION_SPEECH_SEGMENTATION = {
  maximumSegmentCharacters: MAXIMUM_SPEECH_CHUNK_CHARACTERS,
  sentenceBySentence: true,
  shortSegmentMerge: {
    maximumCharacters: MAXIMUM_SPEECH_CHUNK_CHARACTERS,
    minimumSpokenCharacters: 10,
  },
} as const

interface UseCompanionVoiceProps extends Pick<UseVoiceProps, 'message' | 'speech'> {
  readonly widgetId: UseSpeechLipSyncProps['widgetId']
  readonly voiceProfileId: () => string | undefined
  readonly emotions: () => readonly EmotionOption[]
}

export const useCompanionVoice = (props: UseCompanionVoiceProps) => {
  const voice = useVoice(
    {
      ...props,
      ...COMPANION_SPEECH_SEGMENTATION,
      onShape: (...audio) => lipsync.audioShape(...audio),
      openStoredAudio: (message) =>
        replayStoredVoice(message, props.voiceProfileId(), props.emotions()),
      replaySourceKey: props.voiceProfileId,
    },
    createCompanionVoiceClient(props.voiceProfileId),
  )
  const lipsync = useSpeechLipSync({
    message: voice.selected,
    source: () => speechLipSyncSource(props.speech()),
    widgetId: props.widgetId,
  })
  return voice
}
