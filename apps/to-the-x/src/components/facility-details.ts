import {formatDailyRate} from '../game/journey-time'
import {BALANCE} from '../game/balance'
import {FACILITIES, RESOURCE_NAMES} from '../game/catalog'
import {facilityConversion} from '../game/facility-potential'
import {type ResourceNode, RESOURCES} from '../game/core/resources'
import {
  colonyOutput,
  FACILITY_RULES,
  facilityConsumption,
  facilityCost,
  facilityPotential,
  facilityStatus,
} from '../game/facilities'
import {type Building, type FacilityId, type Planet, RESOURCE_IDS} from '../game/types'
import type {Reading} from './observation'

export interface FacilityDetailsOptions {
  /** Facility definition for the reference page. */
  readonly kind: FacilityId
  /** Reference improvement level, ignored for an installed facility. */
  readonly level?: number
  /** Current colony when inspecting an installed facility. */
  readonly planet?: Planet
  /** Specific installed facility; its kind must match the definition. */
  readonly building?: Building
}
export interface FacilityDetails {
  readonly name: string
  readonly level: number
  readonly status: string
  readonly output: readonly Reading[]
  readonly operation: readonly Reading[]
  readonly construction: readonly Reading[]
}
const MAX_DECIMALS = 2
const amount = (value: number) => Number(value.toFixed(MAX_DECIMALS)).toLocaleString('ko-KR')
const rate = formatDailyRate
const productionRate = (value: number) => `+${rate(value)}`
const conversionRows = (
  kind: FacilityId,
  level: number,
  planet?: Planet,
  building?: Building,
): Reading[] => {
  const output = planet === undefined ? null : colonyOutput(planet)
  const flow =
    building === undefined ? undefined : output?.flows.find((entry) => entry.id === building.id)
  const conversion = facilityConversion(kind, planet)
  if (conversion !== null) {
    return [
      ...Object.entries(conversion.outputs).flatMap(([id, quantity]): Reading[] => [
        {
          label: `${RESOURCES[id as ResourceNode].name} 생산`,
          value: productionRate(quantity * level),
        },
        ...(building === undefined
          ? []
          : [{label: '현재 생산', value: productionRate(flow?.produced[id as ResourceNode] ?? 0)}]),
      ]),
      ...Object.entries(conversion.inputs)
        .filter(([id]) => id !== 'energy')
        .map(([id, quantity]) => ({
          label: `${RESOURCES[id as ResourceNode].name} 투입`,
          value: `-${rate(flow?.consumed[id as ResourceNode] ?? quantity * level)}`,
        })),
    ]
  }
  return []
}
const outputRows = (
  kind: FacilityId,
  level: number,
  planet?: Planet,
  building?: Building,
): Reading[] => {
  const output = planet === undefined ? null : colonyOutput(planet)
  const flow =
    building === undefined ? undefined : output?.flows.find((entry) => entry.id === building.id)
  if (facilityConversion(kind, planet) !== null) {
    return conversionRows(kind, level, planet, building)
  }
  const work = flow?.work ?? level
  switch (kind) {
    case 'relay':
      return [
        {label: '자동운송 범위', value: `+${amount((FACILITIES.relay.effects.range ?? 0) * work)}`},
      ]
    case 'laboratory':
      return [
        {
          label: '연구력',
          value: productionRate((FACILITIES.laboratory.effects.research ?? 0) * work),
        },
      ]
    default:
      return []
  }
}
const operationRows = (
  kind: FacilityId,
  level: number,
  planet?: Planet,
  building?: Building,
): Reading[] => {
  const potential = facilityPotential(kind, level, planet)
  const consumption =
    planet !== undefined && building !== undefined
      ? (colonyOutput(planet).flows.find((flow) => flow.id === building.id)?.consumed.consumables ??
        0)
      : building?.enabled === false
        ? 0
        : potential.consumables
  return [
    {label: '필요 전력', value: `${rate(potential.energy)}`},
    ...(potential.consumables > 0 ? [{label: '소모품 투입', value: `-${rate(consumption)}`}] : []),
    {label: '요구 인원', value: amount(FACILITIES[kind].personnel)},
    ...(building === undefined
      ? []
      : [{label: '인원 식량', value: `${rate(facilityConsumption(building).food)}`}]),
    ...(planet === undefined
      ? []
      : [{label: '최소 인구', value: String(colonyOutput(planet).minimum)}]),
  ]
}
const constructionRows = (kind: FacilityId, level: number): Reading[] => {
  const {cost} = FACILITIES[kind]
  const upgrade = facilityCost({kind, level})
  return [
    ...RESOURCE_IDS.filter((id) => (cost[id] ?? 0) > 0).map((id) => ({
      label: `건설 ${RESOURCE_NAMES[id]}`,
      value: amount(cost[id] ?? 0),
    })),
    {label: '건설 에너지', value: String(BALANCE.buildEnergy)},
    {label: '사용 면적', value: String(FACILITIES[kind].space)},
    ...(level >= FACILITY_RULES.maxLevel
      ? [{label: '개선 단계', value: '최대'}]
      : RESOURCE_IDS.filter((id) => (upgrade[id] ?? 0) > 0).map((id) => ({
          label: `다음 개선 ${RESOURCE_NAMES[id]}`,
          value: amount(upgrade[id] ?? 0),
        }))),
    {label: '철거 에너지', value: String(FACILITY_RULES.demolishEnergy)},
    {label: '철거 회수', value: '없음'},
  ]
}
export const facilityDetails = (options: FacilityDetailsOptions): FacilityDetails => {
  const building = options.building?.kind === options.kind ? options.building : undefined
  const level = building?.level ?? options.level ?? 1
  return {
    construction: constructionRows(options.kind, level),
    level,
    name: FACILITIES[options.kind].name,
    operation: operationRows(options.kind, level, options.planet, building),
    output: outputRows(options.kind, level, options.planet, building),
    status:
      options.planet !== undefined && building !== undefined
        ? facilityStatus(options.planet, building)
        : '설계 수치',
  }
}
