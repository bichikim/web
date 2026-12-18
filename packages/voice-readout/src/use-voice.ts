import type {LipSyncOutput} from '@winter-love/poffo-player/lipsync/types'
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  untrack,
} from 'solid-js'
import type {PoffoSpeech} from '@winter-love/wallpaper/settings/library-model'
import {DEFAULT_POFFO_VOICE, poffoVoiceSchema} from '@winter-love/wallpaper/settings/voice'
import type {CreateVoiceClient} from './client'
import {createReadout, type VoiceStatus} from './readout'
import type {SpeechSegmentation, VoiceMessage} from '@winter-love/character-conversation'
import type {VoicePlayback} from './types'
import type {OpenStoredAudio} from './stream-replay'

export interface UseVoiceProps extends SpeechSegmentation {
  readonly speech: Accessor<PoffoSpeech>
  readonly message: Accessor<VoiceMessage | null>
  readonly openStoredAudio?: OpenStoredAudio | undefined
  readonly replaySourceKey?: Accessor<string | undefined> | undefined
  readonly onShape?: LipSyncOutput
  readonly onLevel?: (level: number) => void
}

/** Owns the selected bubble's narration with this widget's preferences. */
export const useVoice = (props: UseVoiceProps, createVoiceClient: CreateVoiceClient) => {
  const voice = createMemo(() => {
    const speech = props.speech()
    const value = poffoVoiceSchema.parse(speech.voice ?? DEFAULT_POFFO_VOICE)
    return {...value, enabled: speech.enabled && value.enabled}
  })
  const [readoutId, setReadoutId] = createSignal<string | undefined>(undefined)
  const [selected, setSelected] = createSignal<VoiceMessage | null>(null)
  const [status, setStatus] = createSignal<VoiceStatus>('idle')
  const [playback, setPlayback] = createSignal<VoicePlayback | null>(null)
  const [error, setError] = createSignal<string | null>(null)
  const onError = (cause: unknown) => {
    console.error('Poffo narration failed', cause)
    setError(cause instanceof Error ? cause.message : '음성 생성에 실패했어요.')
  }
  const reader = createReadout({
    maximumSegmentCharacters: props.maximumSegmentCharacters,
    onError,
    onPlayback: setPlayback,
    onStatus: (status) => {
      setStatus(status)
      if (status === 'playing') {
        setReadoutId(selected()?.id)
      }
      if (status === 'idle') {
        setReadoutId(undefined)
      }
      if (status !== 'idle') {
        setError(null)
      }
    },
    openStoredAudio: props.openStoredAudio,
    port: createVoiceClient({
      analyzeSpeech: () => props.speech().lipsync?.source === 'voice',
      onLevel: (level) => props.onLevel?.(level),
      onShape: (shape, level, weights, pose) => props.onShape?.(shape, level, weights, pose),
      retainLocalModel: true,
    }),
    sentenceBySentence: props.sentenceBySentence,
    shortSegmentMerge: props.shortSegmentMerge,
  })
  createEffect(() => {
    const message = props.message()
    const settings = voice()
    untrack(() => {
      setSelected(message)
      reader.update(message, settings)
    })
  })
  onCleanup(reader.dispose)
  const clear = () => {
    if (selected() !== null) {
      setSelected(null)
      reader.update(null, voice())
    }
    setError(null)
  }
  if (props.replaySourceKey !== undefined) {
    createEffect(
      on(
        props.replaySourceKey,
        () => {
          clear()
          reader.clearReplay()
        },
        {defer: true},
      ),
    )
  }
  const canPlay = (message: VoiceMessage | null) =>
    voice().enabled && (message?.text.trim().length ?? 0) > 0
  const toggle = () => reader.toggle().catch(onError)
  return {
    available: () => canPlay(selected()),
    canPlay,
    clear,
    error,
    playback: () => {
      const active = playback()
      const message = selected()
      if (active === null || message === null || active.message.chat !== message.chat) {
        return null
      }
      return active.message.id === message.id && message.text.startsWith(active.message.text)
        ? {...active, message}
        : active
    },
    readoutId: () => (readoutId() === selected()?.id ? readoutId() : undefined),
    selected,
    status,
    toggle,
    toggleMessage(message: VoiceMessage) {
      if (!canPlay(message)) {
        return
      }
      const current = selected()
      if (current?.id === message.id && current.chat === message.chat) {
        return toggle()
      }
      setSelected(message)
      reader.update(message, voice(), 'replay')
    },
  }
}
