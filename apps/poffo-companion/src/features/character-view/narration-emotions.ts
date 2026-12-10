import {semanticExamples} from '@winter-love/wallpaper/settings/semantic-examples'
import {semanticTargets} from '@winter-love/wallpaper/settings/semantic-targets'
import type {SemanticBinding} from '@winter-love/wallpaper/settings/semantics'
import {
  type EmotionOption,
  MAXIMUM_EMOTION_DESCRIPTION,
  MAXIMUM_EMOTION_EXAMPLES,
  MAXIMUM_EMOTIONS,
} from '../../../../poffo/src/companion/narrated-reply'

export const narrationEmotions = (bindings: readonly SemanticBinding[]): readonly EmotionOption[] =>
  bindings.slice(0, MAXIMUM_EMOTIONS).map((binding) => {
    const entries = semanticExamples(binding)
    const selected =
      entries.find(({language, text}) => language === 'ko' && text.trim() !== '') ??
      entries.find(({text}) => text.trim() !== '')
    const [description, ...examples] = (selected?.text ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    const label = semanticTargets(binding)
      .map(({id}) => id)
      .join(', ')
    return {
      avoid: selected?.excludeText?.slice(0, MAXIMUM_EMOTION_EXAMPLES),
      description: (description ?? (label || binding.id)).slice(0, MAXIMUM_EMOTION_DESCRIPTION),
      examples: examples.join('\n').slice(0, MAXIMUM_EMOTION_EXAMPLES),
      id: binding.id,
    }
  })
