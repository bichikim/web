import {Channel, convertFileSrc, invoke, isTauri} from '@tauri-apps/api/core'
import {createSynthesis as createSupertonicSynthesis} from '@winter-love/supertonic/create-synthesis'
import type {SynthesisClient} from '@winter-love/voice-readout/synthesis'

export type {SynthesisClient, VoiceAudio, VoiceOutput} from '@winter-love/voice-readout/synthesis'

export const createSynthesis = (): SynthesisClient =>
  createSupertonicSynthesis(
    isTauri()
      ? {
          async prepareModel({model, onDownload}) {
            const downloading = new Channel<null>(onDownload)
            const path = await invoke<string>('prepare_voice_model', {downloading, model})
            return `${convertFileSrc(path)}/`
          },
        }
      : {},
  )
