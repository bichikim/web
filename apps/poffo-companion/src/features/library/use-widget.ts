import {type Accessor, createMemo, createSignal} from 'solid-js'
import {
  DEFAULT_POFFO_SPEECH,
  type PoffoSpeech,
  poffoSpeechSchema,
  type PoffoWidget,
} from '@winter-love/wallpaper/settings/library-model'
import {DEFAULT_POFFO_VOICE} from '@winter-love/wallpaper/settings/voice'
import {builtinConnectionProfile} from '@winter-love/wallpaper/settings/builtin/profile'
import {toggleMenuAction} from '@winter-love/wallpaper/settings/toggle-menu-action'
import {
  poffoBindingsSchema,
  poffoTrackingProfilesSchema,
  poffoTrackingSchema,
} from '@winter-love/poffo-player/tracking/settings'
import {type CameraTrackingMode, usesCamera} from '../character-view/camera-tracking'
import {applyAshTouchLayout} from './ash-touch'
import {DEFAULT_COMPANION_LIPSYNC} from './lipsync'
import {voiceProfileId} from '../../../../poffo/src/companion/voice-catalog'

const DEFAULT_PROFILE = {
  speech: {
    ...DEFAULT_POFFO_SPEECH,
    lipsync: DEFAULT_COMPANION_LIPSYNC,
    voice: DEFAULT_POFFO_VOICE,
  },
} as const

interface CharacterSettings {
  readonly lastCameraTracking?: CameraTrackingMode | undefined
  readonly motionId?: PoffoWidget['motionId'] | undefined
  readonly speech: PoffoSpeech
  readonly tracking?: PoffoWidget['tracking'] | undefined
  readonly trackingBindings?: PoffoWidget['trackingBindings'] | undefined
  readonly trackingProfiles?: PoffoWidget['trackingProfiles'] | undefined
  readonly voiceProfileId?: string | undefined
}

const builtin = builtinConnectionProfile('builtin:ash')?.connections
const defaultSettings = (id: string): CharacterSettings =>
  id === 'ash' && builtin !== undefined
    ? {
        ...DEFAULT_PROFILE,
        speech: applyAshTouchLayout({
          ...DEFAULT_PROFILE.speech,
          ...(builtin.semanticBindings === undefined
            ? {}
            : {semanticBindings: builtin.semanticBindings}),
          ...(builtin.touch === undefined ? {} : {touch: builtin.touch}),
        }),
        trackingBindings: builtin.trackingBindings,
      }
    : DEFAULT_PROFILE

const profileKey = (id: string) => `poffo-companion:widget:${id}`
const readTracking = (data: object, defaults: CharacterSettings) => {
  const lastCamera = poffoTrackingSchema.safeParse(
    'lastCameraTracking' in data ? data.lastCameraTracking : undefined,
  ).data
  const bindings = poffoBindingsSchema.safeParse(
    'trackingBindings' in data ? data.trackingBindings : undefined,
  )
  return {
    lastCameraTracking: usesCamera(lastCamera) ? lastCamera : undefined,
    tracking: poffoTrackingSchema.safeParse('tracking' in data ? data.tracking : undefined).data,
    trackingBindings: bindings.data ?? defaults.trackingBindings,
    trackingProfiles: poffoTrackingProfilesSchema.safeParse(
      'trackingProfiles' in data ? data.trackingProfiles : undefined,
    ).data,
  }
}

const readSettings = (id: string): CharacterSettings => {
  const defaults = defaultSettings(id)
  try {
    const data: unknown = JSON.parse(localStorage.getItem(profileKey(id)) ?? 'null')
    if (data === null || typeof data !== 'object') {
      return defaults
    }
    const speech = poffoSpeechSchema.safeParse('speech' in data ? data.speech : undefined)
    const storedSpeech = speech.data ?? defaults.speech
    const savedSpeech = id === 'ash' ? applyAshTouchLayout(storedSpeech) : storedSpeech
    const {voice = DEFAULT_POFFO_VOICE} = savedSpeech
    const motionId = 'motionId' in data ? data.motionId : undefined
    return {
      ...readTracking(data, defaults),
      motionId: typeof motionId === 'string' || motionId === null ? motionId : undefined,
      speech: {
        ...savedSpeech,
        enabled: true,
        lipsync: {...DEFAULT_COMPANION_LIPSYNC, ...savedSpeech.lipsync},
        ...(savedSpeech.semanticBindings === undefined &&
        defaults.speech.semanticBindings !== undefined
          ? {semanticBindings: defaults.speech.semanticBindings}
          : {}),
        voice: {...voice, provider: 'local'},
      },
      voiceProfileId: voiceProfileId.safeParse(
        'voiceProfileId' in data ? data.voiceProfileId : undefined,
      ).data,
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
    const current = settings()
    const next = {...current, ...patch}
    const previousCamera = usesCamera(current.tracking)
      ? current.tracking
      : current.lastCameraTracking
    const saved = {
      ...next,
      lastCameraTracking: usesCamera(next.tracking) ? next.tracking : previousCamera,
    }
    localStorage.setItem(profileKey(key), JSON.stringify(saved))
    setUpdated((profiles) => new Map(profiles).set(key, saved))
  }
  const toggleCameraTracking = () => {
    const {tracking, lastCameraTracking} = settings()
    configure({tracking: usesCamera(tracking) ? 'off' : (lastCameraTracking ?? 'camera')})
  }
  const toggleAction = (actionId: string) => {
    const {speech} = settings()
    const actions = speech.semanticBindings ?? []
    const semanticBindings = toggleMenuAction(actions, actionId)
    if (semanticBindings !== actions) {
      configure({speech: {...speech, semanticBindings}})
    }
  }
  return {configure, settings, toggleAction, toggleCameraTracking}
}
