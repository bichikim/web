import type {PoffoTouch} from '@winter-love/wallpaper/settings/touch'
import type {Accessor} from 'solid-js'
import type {PoffoLipSync} from '@winter-love/wallpaper/settings/lipsync'
import type {MediaFit} from '@winter-love/wallpaper/model'

export interface PoffoDisplayOptions {
  /** Uniform scene sizing; omitted to show the whole scene. */
  readonly fit?: Accessor<MediaFit | undefined>
}

export interface PoffoLipSyncControls {
  readonly lipsync?: Accessor<PoffoLipSync | undefined>
  readonly lipsyncId?: Accessor<string | undefined>
}

export interface PoffoMotionControls {
  readonly motionId?: Accessor<string | null | undefined>
  readonly onMotions?: (ids: readonly string[]) => void
}

export interface PoffoTouchControls {
  readonly touch?: Accessor<PoffoTouch | undefined>
}

import type {TouchParameter} from './touch/types'
import type {TrackingParameter} from './tracking/types'

export interface ParameterSource {
  readonly touchParameters?: Accessor<readonly TouchParameter[]>
  readonly error: Accessor<string | null>
  readonly loading: Accessor<boolean>
  readonly parameters: Accessor<readonly TrackingParameter[]>
}
