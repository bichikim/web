import {daysUntil} from '../game/journey-time'
import {effectDuration} from './effect-duration'
import {type AffectedPopulation, STATUS_EFFECTS} from '../game/status-effects'
import {collapseFoodCapacity, disasterCountdown} from '../game/planet-disaster'
import {CAUSES} from '../game/catalog'
import type {Planet} from '../game/types'
import {encyclopediaImage} from './encyclopedia-image'
import type {Reading} from './observation'
export const statusReadings = (target: AffectedPopulation): readonly Reading[] =>
  (target.statusEffects ?? []).map((id) => ({
    detail: STATUS_EFFECTS[id].removable ? undefined : '제거 불가',
    href: `#/encyclopedia/effects/${id}`,
    icon: encyclopediaImage('effects/fear-of-extinction.md', '../images/fear-of-extinction.png'),
    label: STATUS_EFFECTS[id].name,
    value: effectDuration(STATUS_EFFECTS[id].duration),
  }))

export const planetEffectReadings = (planet: Planet, turn: number): readonly Reading[] => {
  const readings = statusReadings(planet)
  const {disaster} = planet
  if (disaster === undefined) {
    return readings
  }
  const remaining = disasterCountdown(disaster, turn)
  const id = disaster.kind === 'collapse' ? 'ecological-collapse' : 'stellar-flare'
  const topic = {
    href: `#/encyclopedia/effects/${id}`,
    icon: encyclopediaImage(`effects/${id}.md`, `../images/${id}.png`),
    label: CAUSES[disaster.kind].name,
  }
  if (remaining === 0) {
    return [
      ...readings,
      {...topic, detail: '제거 불가', value: disaster.kind === 'collapse' ? '식량 0' : '완료'},
    ]
  }
  const loss =
    disaster.kind === 'collapse'
      ? collapseFoodCapacity(disaster, turn - 1) - collapseFoodCapacity(disaster, turn)
      : undefined
  return [
    ...readings,
    {
      detail: loss === undefined ? '제거 불가' : `제거 불가 · 식량 감소 −${loss}`,
      ...topic,
      countdownMonths: remaining,
      value: `${daysUntil(remaining)}일`,
    },
  ]
}
