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

const createSpeechShapeTrack = () => {
  let shapeCues: readonly LipSyncCue[] | undefined
  return {
    align(audio: VoiceAudio, text: string, signal: AbortSignal) {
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
    get shapeCues() {
      return shapeCues
    },
  }
}

export interface VoiceProviders {
  readonly resolve: (voice: PoffoVoice) => SynthesisClient
  readonly dispose: () => void
  /** Playback rate override for engines that synthesize at their own pace. */
  readonly playbackSpeed?: (voice: PoffoVoice) => number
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
      const {text} = audio
      const track =
        local && options.analyzeSpeech?.() && text !== undefined && audio.shapeSegment === undefined
          ? createSpeechShapeTrack()
          : undefined
      const clip =
        track === undefined
          ? audio
          : {
              ...audio,
              get shapeCues() {
                return track.shapeCues
              },
            }
      return player.enqueue(clip, voice.volume, signal, {
        ...(track === undefined || text === undefined
          ? {}
          : {onScheduled: () => track.align(audio, text, signal)}),
        onStart,
        speed: providers.playbackSpeed?.(voice) ?? (local ? 1 : voice.speed),
      })
    },
    prepare: async (text, voice, signal, observer) => {
      const synthesis = providers.resolve(voice)
      const receive = observer.audio
      if (voice.provider !== 'local' || !options.analyzeSpeech?.() || receive === undefined) {
        return synthesis.generate(text, voice, signal, observer)
      }
      let offset = 0
      let track: ReturnType<typeof createSpeechShapeTrack> | undefined
      const audio = await synthesis.generate(text, voice, signal, {
        ...observer,
        audio: (fragment) => {
          track ??= createSpeechShapeTrack()
          const shapeSegment = {offset, track}
          offset += fragment.samples.length / fragment.sampleRate
          receive({...fragment, shapeSegment})
        },
      })
      track?.align(audio, audio.text ?? text, signal)
      return audio
    },
    setPaused: player.setPaused,
    stop: player.stop,
  }
}
