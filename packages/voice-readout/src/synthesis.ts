import type {PoffoVoice} from '@winter-love/wallpaper/settings/voice'
import type {VoiceStatus} from './readout'
import type {LipSyncCue} from '@winter-love/poffo-player/lipsync/types'

export interface SpeechShapeTrack {
  readonly shapeCues?: readonly LipSyncCue[]
}
export interface VoiceAudio extends SpeechShapeTrack {
  readonly text?: string
  readonly sampleRate: number
  readonly samples: Float32Array
  readonly onPosition?: (seconds: number | null) => void
  readonly shapeSegment?: {
    readonly offset: number
    readonly track: SpeechShapeTrack
  }
}
export interface VoiceOutput {
  readonly status: (value: VoiceStatus) => void
  readonly audio?: (audio: VoiceAudio) => void
}
export interface SynthesisClient {
  readonly dispose: () => void
  readonly generate: (
    text: string,
    voice: PoffoVoice,
    signal: AbortSignal,
    observer: VoiceOutput,
  ) => Promise<VoiceAudio>
}
