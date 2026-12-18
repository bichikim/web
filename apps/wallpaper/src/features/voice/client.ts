import {
  createVoiceClient as createPlayback,
  type VoiceClientOptions,
} from '@winter-love/voice-readout/client'
import {createResidentSynthesis} from './resident-synthesis'
import {createSynthesis} from './synthesis'
import {createLiveSynthesis} from './live-synthesis'

export const createVoiceClient = (options: VoiceClientOptions = {}) => {
  const local = options.retainLocalModel ? createResidentSynthesis() : createSynthesis()
  const chatgpt = createLiveSynthesis()
  return createPlayback(
    {
      dispose: () => {
        local.dispose()
        chatgpt.dispose()
      },
      resolve: (voice) => (voice.provider === 'local' ? local : chatgpt),
    },
    options,
  )
}
