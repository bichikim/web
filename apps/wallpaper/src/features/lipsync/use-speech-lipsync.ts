import {
  useSpeechLipSync as usePlayerSpeechLipSync,
  type UseSpeechLipSyncProps,
} from '@winter-love/poffo-player/lipsync/use-speech-lipsync'
import {createLipSyncPublisher} from './channel'

export const useSpeechLipSync = (props: Omit<UseSpeechLipSyncProps, 'createPublisher'>) =>
  usePlayerSpeechLipSync({...props, createPublisher: createLipSyncPublisher})
