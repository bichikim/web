import {
  useSpeechLipSync as usePlayerSpeechLipSync,
  type UseSpeechLipSyncProps,
} from '@winter-love/poffo-player/lipsync/use-speech-lipsync'
import {type PoffoSpeech, speechLipSyncSource} from '@winter-love/wallpaper/settings/library-model'
import type {Accessor} from 'solid-js'
import {createLipSyncPublisher} from './channel'

interface WallpaperSpeechLipSyncProps extends Omit<
  UseSpeechLipSyncProps,
  'createPublisher' | 'source'
> {
  readonly speech: Accessor<PoffoSpeech>
}

export const useSpeechLipSync = (props: WallpaperSpeechLipSyncProps) =>
  usePlayerSpeechLipSync({
    createPublisher: createLipSyncPublisher,
    message: props.message,
    source: () => speechLipSyncSource(props.speech()),
    widgetId: props.widgetId,
  })
