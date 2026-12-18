import {useVoice as useReadout, type UseVoiceProps} from '@winter-love/voice-readout/use-voice'
import {createVoiceClient} from './client'

export const useVoice = (props: UseVoiceProps) => useReadout(props, createVoiceClient)
