import {createSynthesis} from '@winter-love/supertonic/create-synthesis'
import {createVoiceClient, type CreateVoiceClient} from '@winter-love/voice-readout/client'
import {createResidentSynthesisFactory} from '@winter-love/voice-readout/resident-synthesis'

const createLocalSynthesis = () => createSynthesis({remoteWeights: true})
const createResidentSynthesis = createResidentSynthesisFactory(createLocalSynthesis)

export const createCompanionVoiceClient: CreateVoiceClient = (options) => {
  const local = options.retainLocalModel ? createResidentSynthesis() : createLocalSynthesis()
  return createVoiceClient({dispose: local.dispose, resolve: () => local}, options)
}
