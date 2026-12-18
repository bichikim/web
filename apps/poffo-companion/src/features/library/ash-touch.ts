import type {PoffoSpeech} from '@winter-love/wallpaper/settings/library-model'
import type {TouchParameterBinding} from '@winter-love/poffo-player/touch/settings'

const ASH_TOUCH_REGIONS_VERSION = 14
const ASH_TOUCH_VERSION = 16
const CHEST_PARAMETERS = new Set(['Param53', 'Param54', 'Param55', 'Param56'])

// Shirt, buttons, and chest decorations that are drawn in front of the shirt.
const CHEST_PARTS = [
  'ArtMesh272',
  'ArtMesh276',
  'ArtMesh401',
  'ArtMesh402',
  'ArtMesh403',
  'ArtMesh404',
  'ArtMesh405',
  'ArtMesh406',
  'ArtMesh407',
  'ArtMesh408',
  'ArtMesh409',
  'ArtMesh410',
  'ArtMesh411',
  'ArtMesh412',
  'ArtMesh413',
  'ArtMesh414',
  'ArtMesh415',
  'ArtMesh416',
  'ArtMesh417',
  'ArtMesh418',
  'ArtMesh794',
  'ArtMesh795',
  'ArtMesh797',
  'ArtMesh800',
  'ArtMesh801',
  'ArtMesh803',
  'ArtMesh804',
  'ArtMesh807',
]

// Belt and shorts, including the pouch and hardware that can cover them.
const WAIST_PARTS = [
  'ArtMesh321',
  'ArtMesh322',
  'ArtMesh323',
  'ArtMesh324',
  'ArtMesh326',
  'ArtMesh421',
  'ArtMesh422',
  'ArtMesh423',
  'ArtMesh424',
  'ArtMesh425',
  'ArtMesh426',
  'ArtMesh427',
  'x',
  'x1',
]

const scopeTouchRegions = (parameters: Readonly<Record<string, TouchParameterBinding>>) => {
  const scopedBindings = Object.fromEntries(
    Object.entries(parameters).map(([id, binding]) => [
      id,
      CHEST_PARAMETERS.has(id) ? {...binding, parts: CHEST_PARTS} : binding,
    ]),
  )
  return {
    ...scopedBindings,
    Param61: {axis: 'x', gain: 0.8, ...parameters.Param61, parts: WAIST_PARTS},
    ParamBodyAngleZ: {axis: 'x', gain: 0.25, ...parameters.ParamBodyAngleZ, parts: WAIST_PARTS},
  } satisfies Readonly<Record<string, TouchParameterBinding>>
}

export const applyAshTouchLayout = (speech: PoffoSpeech): PoffoSpeech => {
  const {touch} = speech
  const version = speech.touchBindingsVersion ?? 0
  if (touch === undefined || version >= ASH_TOUCH_VERSION) {
    return speech
  }
  const current = touch.parameters ?? {}
  const parameters = version < ASH_TOUCH_REGIONS_VERSION ? scopeTouchRegions(current) : current
  const waist = parameters.Param61
  return {
    ...speech,
    touch:
      waist === undefined
        ? touch
        : {...touch, parameters: {...parameters, Param61: {...waist, releaseMode: 'spring'}}},
    touchBindingsVersion: ASH_TOUCH_VERSION,
  }
}
