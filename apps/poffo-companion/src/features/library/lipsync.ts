import {DEFAULT_POFFO_LIPSYNC, type PoffoLipSync} from '@winter-love/poffo-player/lipsync/settings'

export const DEFAULT_COMPANION_LIPSYNC = {...DEFAULT_POFFO_LIPSYNC, gain: 3}

const WIDE_VOWEL = 'i'
const WIDE_VOWEL_FORM_SCALE = 0.65
const WIDE_VOWEL_OPENING_SCALE = 0.5

export const companionLipSync = (options: PoffoLipSync | undefined): PoffoLipSync | undefined => {
  if (options === undefined) {
    return undefined
  }
  const vowel = options.shapes?.[WIDE_VOWEL]
  return {
    ...options,
    shapes: {
      ...options.shapes,
      [WIDE_VOWEL]: {
        ...(vowel?.parameterId === undefined
          ? {additionalParameter: {amount: 1, parameterId: 'ParamMouthCornerDrop'}}
          : {}),
        formScale: WIDE_VOWEL_FORM_SCALE,
        openingScale: WIDE_VOWEL_OPENING_SCALE,
        ...vowel,
      },
    },
  }
}
