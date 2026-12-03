import type {Accessor} from 'solid-js'
import type {PoffoVoice} from '@winter-love/wallpaper/settings/voice'
import {useVoicePreview as useReadoutPreview} from '@winter-love/voice-readout/use-voice-preview'
import {createVoiceClient} from './client'

export const useVoicePreview = (voice: Accessor<PoffoVoice>) =>
  useReadoutPreview(voice, createVoiceClient)
