import {formatDailyRate} from '../game/journey-time'
import {MODULES, RESOURCE_NAMES} from '../game/catalog'
import {moduleDemand} from '../game/module-demand'
import {type ModuleId, RESOURCE_IDS} from '../game/types'
import type {Reading} from './observation'
/** Baseline reference values; installed counts follow the shared development curve. */
export const moduleReadings = (kind: ModuleId): readonly Reading[] => {
  const definition = MODULES[kind]
  const demand = moduleDemand(kind, 1)
  return [
    {label: '모듈 공간', value: String(definition.space)},
    ...(demand.energy > 0 ? [{label: '필요 전력', value: formatDailyRate(demand.energy)}] : []),
    ...(definition.personnel === undefined
      ? []
      : [{label: '요구 인원', value: String(definition.personnel)}]),
    ...RESOURCE_IDS.filter((id) => (definition.cost[id] ?? 0) > 0).map((id) => ({
      label: `설치 ${RESOURCE_NAMES[id]}`,
      value: String(definition.cost[id]),
    })),
  ]
}
