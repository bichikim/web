import {availableCommandTypes, filterCommandParameters} from './command-availability'
import {dailyEnergyInput, dailyEnergyRange} from './valid-command-number'
import {buildCommand} from './build-command'
import {planetCommand, systemCommand, yardCommand} from './command-scope'
import {targetOptions} from './command-target-options'
export {buildCommand} from './build-command'
export {planetCommand, systemCommand, yardCommand} from './command-scope'
export {targetOptions} from './command-target-options'
import {productionLevel, productionModuleName, productionSlots} from '../game/production-slots'
import {facilityHost, siteBuildings} from '../game/orbital-station'
import {freeCrew} from '../game/crew-professions'
import {executeOrder} from '../game/orders'
import {BALANCE} from '../game/balance'
import {maxOrderAmount, minOrderAmount} from '../game/order-amount'
import {availableActions} from '../game/available-actions'
import {facilityStatus} from '../game/facilities'
import {cruiseEnergy, cruiseLegDistance} from '../game/cruise-distance'
import {FACILITIES, FACILITY_CHANGE_NAMES, MODULES, RESEARCH, RESOURCE_NAMES} from '../game/catalog'
import {
  type FacilityId,
  type GameState,
  type ModuleId,
  type ProductionModule,
  PRODUCTION_MODULES,
  type Order,
  type PopulationSource,
  type Profession,
  type ResearchId,
  type ResourceId,
  SOURCE_IDS,
  type SourceId,
} from '../game/types'
export interface CommandValues {
  readonly action: Order['type']
  readonly target: string
  readonly module: ModuleId | 'section' | `${ProductionModule}:${number}`
  readonly research: ResearchId
  readonly building: string
  readonly change: 'upgrade' | 'enable' | 'disable' | 'demolish'
  readonly facility: FacilityId
  readonly transferResource: ResourceId | 'population'
  readonly direction: 'to-ship' | 'to-base'
  readonly source: PopulationSource
  readonly profession: Profession
  readonly enabled: 'yes' | 'no'
  readonly amount: string
  readonly craft: string
  readonly job: SourceId | 'survey'
  readonly role: 'scout' | 'miner'
  readonly allocation: string
  readonly policy: 'maintain' | 'grow'
}
export interface CommandOption {
  readonly detail?: string
  readonly group?: string
  readonly value: string
  readonly label: string
}
export interface CommandNumberRange {
  readonly min: number
  readonly max: number
  readonly step: number
  readonly unit?: 'daily'
}
export interface CommandField {
  readonly detail?: string
  readonly key: keyof CommandValues
  readonly label: string
  readonly options: readonly CommandOption[]
  readonly number?: CommandNumberRange
}
const INITIAL_CRAFT_ENERGY = 6
export const INITIAL_COMMAND: CommandValues = {
  action: 'mothership',
  allocation: String(dailyEnergyInput(INITIAL_CRAFT_ENERGY)),
  amount: '8',
  building: '',
  change: 'upgrade',
  craft: 'scout-1',
  direction: 'to-ship',
  enabled: 'yes',
  facility: 'farm',
  job: 'survey',
  module: 'battery',
  policy: 'maintain',
  profession: 'crew',
  research: 'navigation',
  role: 'miner',
  source: 'population',
  target: '',
  transferResource: 'metal',
}
export const COMMAND_NAMES = {
  abandon: '함선 남기기',
  analyze: '항성계 분석',
  craft: '함선 건조',
  'dismantle-module': '모듈 철거',
  facility: '시설 건설',
  'manage-facility': '설비 관리',
  module: '모함 모듈 설치·증축',
  mothership: '모함 건조',
  move: '행성으로 항해',
  reclaim: '개발 면적 확장',
  repair: '모함 수리',
  research: '연구 시작·변경',
  restore: '생태 복원',
  return: '함선 귀환',
  route: '워프 경로 확보',
  send: '함선에 임무 지시',
  settle: '행성에 정착',
  station: '우주정거장 건설',
  'toggle-module': '모듈 가동 설정',
  train: '모함 직무 전환',
  transfer: '물자·인원 이송',
  warp: '다른 항성계로 워프',
}
const entries = (names: Readonly<Record<string, string>>) =>
  Object.entries(names).map(([value, label]) => ({label, value}))
const named = (
  names: Readonly<
    Record<
      string,
      {
        readonly name: string
      }
    >
  >,
) => Object.entries(names).map(([value, item]) => ({label: item.name, value}))
const facilityFields = (state: GameState, values: CommandValues): CommandField[] => {
  const fields: CommandField[] = []
  if (values.action === 'facility') {
    fields.push({
      key: 'facility',
      label: '시설',
      options: named(FACILITIES).filter(
        (entry) =>
          executeOrder(
            state,
            {facility: entry.value as FacilityId, planet: values.target, type: 'facility'},
            'preview',
          ).ok,
      ),
    })
  }
  if (values.action === 'manage-facility') {
    const planet = facilityHost(state, values.target)
    fields.push(
      {
        key: 'building',
        label: '설비',
        options:
          planet === undefined
            ? []
            : siteBuildings(planet, values.target).map((building) => ({
                label: [
                  FACILITIES[building.kind].name,
                  building.id.split(':').at(-1),
                  `· Lv${building.level}`,
                  facilityStatus(planet, building),
                ].join(' '),
                value: building.id,
              })),
      },
      {
        key: 'change',
        label: '변경',
        options: entries(FACILITY_CHANGE_NAMES),
      },
    )
  }
  return fields
}
const workforceFields = (state: GameState, values: CommandValues): CommandField[] => {
  const {action} = values
  const fields: CommandField[] = []
  if (action === 'train') {
    fields.push({
      key: 'source',
      label: '전환 전',
      options: entries({
        crew: '승무원',
        population: '일반 인구',
        researcher: '연구원',
        worker: '작업자',
      }).filter((entry) => freeCrew(state, entry.value as PopulationSource) > 0),
    })
  }
  if (action === 'train') {
    fields.push({
      key: 'profession',
      label: '전환 후',
      options: entries({
        crew: '승무원',
        researcher: '연구원',
        worker: '작업자',
      }).filter((entry) => entry.value !== values.source),
    })
  }
  if (action === 'toggle-module') {
    fields.push({
      key: 'enabled',
      label: '가동',
      options: entries({no: '정지', yes: '가동'}).filter(
        (entry) =>
          entry.value ===
          (values.module !== 'section' && state.paused.includes(values.module as ModuleId)
            ? 'yes'
            : 'no'),
      ),
    })
  }
  if (action === 'transfer') {
    fields.push({
      key: 'direction',
      label: '방향',
      options: entries({'to-base': '내보내기', 'to-ship': '가져오기'}),
    })
  }
  return fields
}
const equipmentFields = (state: GameState, values: CommandValues): CommandField[] => {
  const {action} = values
  const fields: CommandField[] = []
  if (['module', 'priority', 'toggle-module', 'dismantle-module'].includes(action)) {
    fields.push({
      key: 'module',
      label: '모듈',
      options: [
        ...named(MODULES).filter(
          (entry) =>
            entry.value !== 'construction-yard' &&
            (action === 'module' ||
              (state.modules[entry.value as ModuleId] > 0 &&
                (action !== 'dismantle-module' ||
                  executeOrder(
                    state,
                    {module: entry.value as ModuleId, type: 'dismantle-module'},
                    'preview',
                  ).ok))),
        ),
        ...(action === 'module'
          ? [
              {label: '원통 구간 증축', value: 'section'},
              ...PRODUCTION_MODULES.flatMap((module) =>
                productionSlots(state, module).map((slot) => ({
                  label: `${productionModuleName(state, module, slot)} → Lv${productionLevel(state, module, slot) + 1}`,
                  value: `${module}:${slot}`,
                })),
              ),
            ]
          : []),
      ],
    })
  }
  if (action === 'craft') {
    fields.push({key: 'role', label: '함종', options: entries({miner: '채집선', scout: '탐사선'})})
  }
  return fields
}
const quantityField = (state: GameState, values: CommandValues): CommandField => {
  const {action} = values
  const order = buildCommand(state, values, false, true)
  const distance = action === 'move' ? cruiseLegDistance(state, values.target) : undefined
  const maximum = maxOrderAmount(state, order)
  const minimum = minOrderAmount(state, order)
  const daily = action === 'route' || action === 'move'
  return {
    detail: distance === undefined ? undefined : `도착까지 에너지 ${cruiseEnergy(state, distance)}`,
    key: 'amount',
    label: daily ? '일별 투입 에너지' : action === 'transfer' ? '수량' : '인원',
    number: daily ? dailyEnergyRange(minimum, maximum) : {max: maximum, min: minimum, step: 1},
    options: [],
  }
}
/** Composes executable fields; omitted actions allows every supported command. */
export const commandFields = (
  state: GameState,
  values: CommandValues,
  actions: readonly Order['type'][] = Object.keys(COMMAND_NAMES) as Order['type'][],
): readonly CommandField[] => {
  const {action} = values
  const allowed = availableCommandTypes(state, actions)
  const fields: CommandField[] = [
    {
      key: 'action',
      label: '명령',
      options: entries(COMMAND_NAMES).filter((entry) => allowed.has(entry.value)),
    },
  ]
  if (planetCommand(action) || systemCommand(action) || yardCommand(action)) {
    fields.push({
      key: 'target',
      label: '대상',
      options: targetOptions(state, action),
    })
  }
  fields.push(...equipmentFields(state, values))
  fields.push(...facilityFields(state, values))
  fields.push(...workforceFields(state, values))
  if (action === 'research') {
    fields.push({key: 'research', label: '기술', options: named(RESEARCH)})
  }
  if (action === 'transfer') {
    fields.push({
      key: 'transferResource',
      label: '자원',
      options: entries({
        ...RESOURCE_NAMES,
        population: '인구',
      }).filter((entry) => entry.value !== 'rare'),
    })
  }
  const selectedCraft = state.crafts.find((craft) => craft.id === values.target)
  if (['send', 'return', 'abandon'].includes(action) && selectedCraft === undefined) {
    fields.push({
      key: 'craft',
      label: '함선',
      options: [
        ...state.crafts
          .filter((craft) => craft.status !== 'abandoned')
          .map((craft) => ({label: craft.name, value: craft.id})),
        ...(action === 'send' ? [{label: '임무에 맞는 격납 함선 전체', value: 'all'}] : []),
      ],
    })
  }
  if (action === 'send') {
    fields.push(
      {
        key: 'job',
        label: '임무',
        options: [
          {label: '현지 탐사', value: 'survey'},
          ...SOURCE_IDS.map((value) => ({label: RESOURCE_NAMES[value], value})).map((entry) => ({
            ...entry,
            label: `${entry.label} 채집`,
          })),
        ],
      },
      {
        key: 'allocation',
        label: '함선 일별 투입 에너지',
        number: dailyEnergyRange(1, BALANCE.vesselEnergy),
        options: [],
      },
    )
  }
  if (action === 'birth') {
    fields.push({
      key: 'policy',
      label: '정책',
      options: entries({grow: '출생 장려', maintain: '현재 인구 유지'}),
    })
  }
  if (['route', 'move', 'settle', 'transfer', 'train'].includes(action)) {
    fields.push(quantityField(state, values))
  }
  return filterCommandParameters(state, values, fields)
}
