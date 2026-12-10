import type {LipSyncCue, LipSyncOutput} from '@winter-love/poffo-player/lipsync/types'
import type {VoiceReadoutPort} from './readout'
import {createAudioPlayer} from './audio-player'
import type {PoffoVoice} from '@winter-love/wallpaper/settings/voice'
import type {SynthesisClient, VoiceAudio} from './synthesis'
import {alignSpeechShapes} from './align-speech-shapes'

export interface VoiceClientOptions {
  readonly retainLocalModel?: boolean
  readonly analyzeSpeech?: () => boolean
  readonly onShape?: LipSyncOutput
  readonly onLevel?: (level: number) => void
}

export type CreateVoiceClient = (options: VoiceClientOptions) => VoiceReadoutPort

const scheduleSpeechShapes = (audio: VoiceAudio, text: string, signal: AbortSignal) => {
  let shapeCues: readonly LipSyncCue[] | undefined
  return {
    clip: {
      ...audio,
      get shapeCues() {
        return shapeCues
      },
    },
    onScheduled() {
      alignSpeechShapes({audio, signal, text})
        .then((cues) => {
          if (!signal.aborted) {
            shapeCues = cues
          }
        })
        .catch((cause: unknown) => {
          if (!signal.aborted) {
            console.warn('Poffo speech alignment failed', cause)
          }
        })
    },
  }
}

export interface VoiceProviders {
  readonly resolve: (voice: PoffoVoice) => SynthesisClient
  readonly dispose: () => void
}

/** Owns playback and aligns local synthesis with mouth poses. */
export const createVoiceClient = (
  providers: VoiceProviders,
  options: VoiceClientOptions,
): VoiceReadoutPort => {
  const player = createAudioPlayer(options.onLevel, options.onShape, options.analyzeSpeech)
  return {
    dispose: () => {
      providers.dispose()
      player.dispose()
    },
    play: (audio, voice, signal, onStart) => {
      const local = voice.provider === 'local'
      const aligned =
        local && options.analyzeSpeech?.() && audio.text !== undefined
          ? scheduleSpeechShapes(audio, audio.text, signal)
          : undefined
      return player.enqueue(aligned?.clip ?? audio, voice.volume, signal, {
        ...(aligned === undefined ? {} : {onScheduled: aligned.onScheduled}),
        onStart,
        speed: local ? 1 : voice.speed,
      })
    },
    prepare: (text, voice, signal, observer) =>
      providers.resolve(voice).generate(text, voice, signal, observer),
    setPaused: player.setPaused,
    stop: player.stop,
  }
}
