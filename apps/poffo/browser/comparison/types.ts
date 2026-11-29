import type {RenderResult} from '../../validation/surface-rebuild/comparison/types'

declare global {
  var preparationGate:
    | {armed: boolean; blocked: boolean; calls: number; failNext?: boolean; release?: () => void}
    | undefined
  var comparisonResults: RenderResult[]
  var modeResults: RenderResult[]
  var flushGate:
    | {armed: boolean; blocked: boolean; failNext?: boolean; release?: () => void}
    | undefined
}

export {}
