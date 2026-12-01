import type {LipSyncMotion, LipSyncPose, LipSyncWeights} from './types'
import {
  LIP_SYNC_SHAPES,
  type LipSyncShape,
  type LipSyncSource,
} from '@winter-love/wallpaper/settings/lipsync'

export interface LipSyncFrame {
  readonly widgetId: string
  readonly source: Exclude<LipSyncSource, 'off'>
  readonly level: number
  readonly weights?: LipSyncWeights
  readonly openingWeights?: LipSyncWeights
  readonly shape?: LipSyncShape | null
  readonly motion?: LipSyncMotion
}
export const LIP_SYNC_EVENT = 'poffo-lipsync'
const WEIGHT_TOLERANCE = 0.000001
const isLevel = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
const isMotion = (value: unknown): value is LipSyncMotion =>
  value !== null &&
  typeof value === 'object' &&
  'phase' in value &&
  (value.phase === 'prepare' || value.phase === 'hold' || value.phase === 'release') &&
  'weight' in value &&
  isLevel(value.weight)
const isWeights = (value: unknown): value is LipSyncWeights =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.entries(value).every(
    ([key, weight]) =>
      LIP_SYNC_SHAPES.some((shape) => shape === key) &&
      typeof weight === 'number' &&
      Number.isFinite(weight) &&
      weight >= 0 &&
      weight <= 1,
  ) &&
  Object.values(value).reduce((sum: number, weight: number) => sum + weight, 0) <=
    1 + WEIGHT_TOLERANCE
export const isLipSyncFrame = (value: unknown): value is LipSyncFrame =>
  value !== null &&
  typeof value === 'object' &&
  'widgetId' in value &&
  typeof value.widgetId === 'string' &&
  'source' in value &&
  (value.source === 'voice' || value.source === 'speech' || value.source === 'microphone') &&
  'level' in value &&
  isLevel(value.level) &&
  (!('weights' in value) || isWeights(value.weights)) &&
  (!('openingWeights' in value) || isWeights(value.openingWeights)) &&
  (!('motion' in value) || isMotion(value.motion)) &&
  (!('shape' in value) ||
    value.shape === null ||
    LIP_SYNC_SHAPES.some((shape) => shape === value.shape))

export type SubscribeLipSync = (
  widgetId: string,
  receive: (frame: LipSyncFrame) => void,
) => (() => void) | Promise<() => void>

export const sendLocalLipSync = (frame: LipSyncFrame): boolean =>
  globalThis.dispatchEvent(new CustomEvent(LIP_SYNC_EVENT, {detail: frame}))

interface LipSyncInput {
  readonly source: LipSyncFrame['source']
  readonly level: number
  readonly shape?: LipSyncShape | null | undefined
  readonly pose?: LipSyncPose | undefined
}

export const createLipSyncFrame = (
  widgetId: string,
  {source, level, shape, pose}: LipSyncInput,
): LipSyncFrame => ({
  ...(pose?.weights === undefined ? {} : {weights: pose.weights}),
  ...(pose?.openingWeights === undefined ? {} : {openingWeights: pose.openingWeights}),
  ...(pose?.motion === undefined ? {} : {motion: pose.motion}),
  level: Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0,
  shape: shape ?? null,
  source,
  widgetId,
})

export const createLocalLipSyncPublisher =
  (widgetId: string) =>
  (
    source: LipSyncFrame['source'],
    level: number,
    shape?: LipSyncShape | null,
    pose?: LipSyncPose,
  ) => {
    sendLocalLipSync(createLipSyncFrame(widgetId, {level, pose, shape, source}))
  }

export const subscribeLocalLipSync = (
  widgetId: string,
  receive: (frame: LipSyncFrame) => void,
): (() => void) => {
  const handle = (event: Event) => {
    if (
      event instanceof CustomEvent &&
      isLipSyncFrame(event.detail) &&
      event.detail.widgetId === widgetId
    ) {
      receive(event.detail)
    }
  }
  globalThis.addEventListener(LIP_SYNC_EVENT, handle)
  return () => globalThis.removeEventListener(LIP_SYNC_EVENT, handle)
}
