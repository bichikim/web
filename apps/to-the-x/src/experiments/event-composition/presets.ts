import {ENCOUNTERS_PRESETS} from './presets/encounters'
import {OPERATIONS_PRESETS} from './presets/operations'
import {DISCOVERIES_PRESETS} from './presets/discoveries'
import type {Preset} from './types'
export const PRESETS: readonly Preset[] = [
  ...OPERATIONS_PRESETS,
  ...ENCOUNTERS_PRESETS,
  ...DISCOVERIES_PRESETS,
]
