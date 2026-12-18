import {createVoiceClient, type CreateVoiceClient} from '@winter-love/voice-readout/client'
import type {SynthesisClient, VoiceAudio} from '@winter-love/voice-readout/synthesis'
import {synthesizeCloudVoice} from './cloud-synthesis'

const REPLAY_LIMIT_BYTES = 16_000_000

const createReplaySynthesis = (selectedVoice: () => string | undefined): SynthesisClient => {
  const clips = new Map<string, VoiceAudio>()
  let bytes = 0
  return {
    dispose() {
      clips.clear()
      bytes = 0
    },
    async generate(text, _voice, signal, observer) {
      signal.throwIfAborted()
      const voiceProfileId = selectedVoice()
      const key = JSON.stringify([voiceProfileId, text])
      const cached = clips.get(key)
      if (cached !== undefined) {
        clips.delete(key)
        clips.set(key, cached)
        return cached
      }
      const audio = await synthesizeCloudVoice(text, voiceProfileId, signal, observer)
      signal.throwIfAborted()
      const size = audio.samples.byteLength
      if (size > REPLAY_LIMIT_BYTES || clips.has(key)) {
        return audio
      }
      for (const [oldest, clip] of clips) {
        if (bytes + size <= REPLAY_LIMIT_BYTES) {
          break
        }
        clips.delete(oldest)
        bytes -= clip.samples.byteLength
      }
      clips.set(key, audio)
      bytes += size
      return audio
    },
  }
}

export const createCompanionVoiceClient =
  (selectedVoice: () => string | undefined): CreateVoiceClient =>
  (options) => {
    const synthesis = createReplaySynthesis(selectedVoice)
    return createVoiceClient(
      {
        dispose: synthesis.dispose,
        playbackSpeed: (voice) => voice.speed,
        resolve: () => synthesis,
      },
      options,
    )
  }
