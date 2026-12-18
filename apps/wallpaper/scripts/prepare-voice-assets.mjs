import {createVoiceAssets} from '@winter-love/supertonic/assets'
import {appCacheDirectory} from './model-cache.mjs'

export const {prepareVoiceAssets, voiceAssets, voiceDirectory, voiceModelAssets, voiceRuntime} =
  createVoiceAssets(appCacheDirectory())
