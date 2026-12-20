import {type Accessor, createEffect, createSignal, on} from 'solid-js'
import {getAppLocale} from 'src/features/locale'
import type {SupertonicLanguage} from '@winter-love/supertonic/language'
import type {SupertonicModelId, SupertonicVoiceId} from '@winter-love/supertonic/model'
import {DEFAULT_DIALOGUE_MODEL_ID, DEFAULT_DIALOGUE_VOICE_ID} from '../speech-defaults'

interface SpeechSelectionOptions {
  readonly dialogueId: Accessor<string | null>
  readonly onLanguageChange: () => void
}

export const useSpeechSelection = (props: SpeechSelectionOptions) => {
  const [language, setLanguage] = createSignal<SupertonicLanguage>(getAppLocale())
  const [modelId, setModelId] = createSignal<SupertonicModelId>(DEFAULT_DIALOGUE_MODEL_ID)
  const [voiceId, setVoiceId] = createSignal<SupertonicVoiceId>(DEFAULT_DIALOGUE_VOICE_ID)
  let explicitlySelected = false
  const changeLanguage = (next: SupertonicLanguage) => {
    if (next !== language()) {
      setLanguage(next)
      props.onLanguageChange()
    }
  }
  const selectLanguage = (next: SupertonicLanguage) => {
    explicitlySelected = true
    changeLanguage(next)
  }
  createEffect(
    on(props.dialogueId, () => {
      explicitlySelected = false
    }),
  )
  createEffect(
    on(
      getAppLocale,
      (locale) => {
        if (props.dialogueId() === null && !explicitlySelected) {
          changeLanguage(locale)
        }
      },
      {defer: true},
    ),
  )
  return {language, modelId, selectLanguage, setLanguage, setModelId, setVoiceId, voiceId}
}
