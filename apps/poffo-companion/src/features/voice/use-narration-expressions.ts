import {type Accessor, createMemo} from 'solid-js'
import type {SemanticFrame} from '@winter-love/wallpaper/settings/semantics'
import type {useCompanionVoice} from './use-voice'

interface NarrationExpressionOptions {
  readonly voice: Pick<ReturnType<typeof useCompanionVoice>, 'playback' | 'selected' | 'status'>
  readonly widgetId: Accessor<string>
}

export const useNarrationExpressions = (options: NarrationExpressionOptions) =>
  createMemo<SemanticFrame | undefined>((previous) => {
    const widgetId = options.widgetId()
    const status = options.voice.status()
    const playback = options.voice.playback()
    const selected = options.voice.selected()
    const current = previous?.widgetId === widgetId ? previous : undefined
    const ended =
      current === undefined ? undefined : {...current, narration: {phase: 'ended'} as const}
    if (status === 'idle' || status === 'paused' || selected === null) {
      return ended
    }
    if (playback === null) {
      return current?.narration?.phase === 'playing' && current.narration.readoutId === selected.id
        ? current
        : ended
    }
    const {message, offset} = playback
    const expression = message.expressions?.find(({start, end}) => start <= offset && offset < end)
    const emotion = expression?.emotion
    return {
      narration: {phase: 'playing', readoutId: message.id},
      scores: typeof emotion === 'string' ? {[emotion]: 1} : {},
      widgetId,
    }
  })
