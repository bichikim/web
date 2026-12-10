import {type Accessor, createMemo, createSignal} from 'solid-js'
import {
  DEFAULT_POFFO_SPEECH,
  type PoffoSpeech,
  poffoSpeechSchema,
  type PoffoWidget,
} from '@winter-love/wallpaper/settings/library-model'
import {DEFAULT_POFFO_VOICE} from '@winter-love/wallpaper/settings/voice'
import {builtinConnectionProfile} from '@winter-love/wallpaper/settings/builtin/profile'
import {poffoBindingsSchema, poffoTrackingSchema} from '@winter-love/poffo-player/tracking/settings'
import type {ConversationMode} from '../conversation'

const DEFAULT_PROFILE = {
  mode: 'cloud',
  speech: {...DEFAULT_POFFO_SPEECH, voice: {...DEFAULT_POFFO_VOICE, gpu: false}},
} as const

interface CharacterSettings {
  readonly mode: ConversationMode
  readonly motionId?: PoffoWidget['motionId'] | undefined
  readonly speech: PoffoSpeech
  readonly tracking?: PoffoWidget['tracking'] | undefined
  readonly trackingBindings?: PoffoWidget['trackingBindings'] | undefined
}

const builtin = builtinConnectionProfile('builtin:ash')?.connections
const defaultSettings = (id: string): CharacterSettings =>
  id === 'ash' && builtin !== undefined
    ? {
        ...DEFAULT_PROFILE,
        speech: {
          ...DEFAULT_PROFILE.speech,
          ...(builtin.semanticBindings === undefined
            ? {}
            : {semanticBindings: builtin.semanticBindings}),
          ...(builtin.touch === undefined ? {} : {touch: builtin.touch}),
        },
        trackingBindings: builtin.trackingBindings,
      }
    : DEFAULT_PROFILE

const profileKey = (id: string) => `poffo-companion:widget:${id}`
const readSettings = (id: string): CharacterSettings => {
  const defaults = defaultSettings(id)
  try {
    const data: unknown = JSON.parse(localStorage.getItem(profileKey(id)) ?? 'null')
    if (data === null || typeof data !== 'object') {
      return defaults
    }
    const mode = 'mode' in data && data.mode === 'local' ? 'local' : 'cloud'
    const speech = poffoSpeechSchema.safeParse('speech' in data ? data.speech : undefined)
    const savedSpeech = {...defaults.speech, ...speech.data}
    const {voice} = savedSpeech
    const tracking = poffoTrackingSchema.safeParse('tracking' in data ? data.tracking : undefined)
    const bindings = poffoBindingsSchema.safeParse(
      'trackingBindings' in data ? data.trackingBindings : undefined,
    )
    const motionId = 'motionId' in data ? data.motionId : undefined
    return {
      mode,
      motionId: typeof motionId === 'string' || motionId === null ? motionId : undefined,
      speech:
        voice === undefined ? savedSpeech : {...savedSpeech, voice: {...voice, provider: 'local'}},
      tracking: tracking.data,
      trackingBindings: bindings.data ?? defaults.trackingBindings,
    }
  } catch {
    return defaults
  }
}

export const useWidget = (id: Accessor<string>) => {
  const [updated, setUpdated] = createSignal<ReadonlyMap<string, CharacterSettings>>(new Map())
  const settings = createMemo(() => updated().get(id()) ?? readSettings(id()))
  const configure = (patch: Partial<CharacterSettings>) => {
    const key = id()
    const next = {...settings(), ...patch}
    localStorage.setItem(profileKey(key), JSON.stringify(next))
    setUpdated((current) => new Map(current).set(key, next))
  }
  return {configure, settings}
}
