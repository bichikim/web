import type {PoffoVoice} from '@winter-love/wallpaper/settings/voice'
import type {VoiceStatus} from './readout'
import type {LipSyncCue} from '@winter-love/poffo-player/lipsync/types'

export interface VoiceAudio {
  readonly text?: string
  readonly sampleRate: number
  readonly samples: Float32Array
  readonly shapeCues?: readonly LipSyncCue[]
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
