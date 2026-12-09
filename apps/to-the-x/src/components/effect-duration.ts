import {daysUntil} from '../game/journey-time'
import type {EffectDuration} from '../game/status-effects'
export const effectDuration = (duration: EffectDuration): string => {
  switch (duration.kind) {
    case 'infinite':
      return '무한'
    case 'finite':
      return `남은 ${daysUntil(duration.remainingTurns)}일`
  }
}
