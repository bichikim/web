import {createResidentSynthesisFactory} from '@winter-love/voice-readout/resident-synthesis'
import {createSynthesis} from './synthesis'

export const createResidentSynthesis = createResidentSynthesisFactory(createSynthesis)
