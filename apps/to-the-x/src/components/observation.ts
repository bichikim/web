import {daysUntil, formatDailyRate} from '../game/journey-time'
import {planetEffectReadings, statusReadings} from './status-readings'
import {moduleCost} from '../game/module-cost'
import {settlementStatus} from '../game/settlement-status'
import {baseLifetime} from '../game/base-lifetime'
import {commanderMultiplier} from '../game/commanders'
import {planetPhysics} from './planet-physics'
import {mothershipName, objectMothership, selectMothership} from '../game/mothership-fleet'
import {routeBetween} from '../game/routes'
import {warpReach} from '../game/warp-reach'
import {discoveryLevel, planetEnvironmentKnown, scannerCapability} from '../game/discovery'
import {galaxyCatalog, systemDistance} from '../game/generation/galaxy'
import {siteFacilityReadings} from './facility-observation'
export {facilityObservation} from './facility-observation'
import {stationHost, stationName} from '../game/orbital-station'
import {buildingSpace} from '../game/facilities'
import {BALANCE} from '../game/balance'
import {
  CAUSES,
  CRAFT_STATUS_NAMES,
  DEPOSIT_NAMES,
  MODULES,
  PROFESSION_NAMES,
  RESEARCH,
  RESOURCE_NAMES,
} from '../game/catalog'
import {colonyOutput} from '../game/economy'
import {type StellarObject, stellarObjects, stellarSystemId} from '../game/stellar-objects'
import {constructionName} from '../game/orders'
import {currentSystem, moduleSpace} from '../game/state'
import {
  type Craft,
  DISCOVERY_LEVELS,
  type GameState,
  type ModuleId,
  type Planet,
  RESOURCE_IDS,
  SOURCE_IDS,
  type SystemId,
  type SystemMarker,
} from '../game/types'
import type {ChartView} from '../rendering/chart'
export type ObservationTab =
  | 'overview'
  | 'resources'
  | 'production'
  | 'operations'
  | 'survival'
  | 'facilities'
  | 'effects'
export interface Reading {
  /** Secondary information, omitted when the reading needs only a label and value. */
  readonly icon?: string
  readonly detail?: string
  readonly facilityId?: string
  readonly label: string
  readonly value: string
  readonly countdownMonths?: number
  readonly href?: string
  readonly warning?: boolean
}
export interface Observation {
  readonly title: string
  readonly rows: readonly Reading[]
  readonly groups?: readonly ObservationGroup[]
}
export interface ObservationGroup extends Observation {
  readonly id: string
}
const LUMINOSITY_PRECISION = 3
const habitatLabel = (planet: Planet) => {
  return `${Math.round(colonyOutput(planet).habitat * BALANCE.percent)}%`
}
const resourceRows = (planet: Planet): readonly Reading[] =>
  planet.surveyed
    ? SOURCE_IDS.map((id) => ({
        label: DEPOSIT_NAMES[id],
        value: String(Math.floor(planet.deposits[id])),
      }))
    : []
const productionRows = (state: GameState, planet: Planet): readonly Reading[] => {
  const output = colonyOutput(planet)
  const resources = ['food', 'energy', 'metal', 'alloy', 'consumables'] as const
  const produced = {
    ...output.produced,
    consumables:
      (output.produced.consumables ?? 0) * commanderMultiplier(state, 'economy', planet.id),
  }
  const consumed = {...output.consumed, food: (output.consumed.food ?? 0) + output.demand}
  return [
    ...resources.map((resource) => {
      const balance =
        resource === 'energy'
          ? output.energyBalance
          : (produced[resource] ?? 0) - (consumed[resource] ?? 0)
      return {
        label: resource === 'energy' ? '에너지' : RESOURCE_NAMES[resource],
        value: formatDailyRate(balance, balance !== 0),
      }
    }),
    {label: '자연 식량원 생산', value: formatDailyRate(output.regeneration)},
  ]
}
const planetaryRows = (
  state: GameState,
  planet: Planet,
  tab: ObservationTab,
): readonly Reading[] => {
  switch (tab) {
    case 'overview':
      return [
        {
          label: '종류',
          value: {colony: '식민지', outpost: '준식민지', unsettled: '미정착 행성'}[
            settlementStatus(planet, state.turn)
          ],
        },
        ...planetPhysics(planet).slice(0, 1),
        {
          label: '거주 적합도',
          value: habitatLabel(planet),
        },
        ...planetPhysics(planet).slice(1),
      ]
    case 'effects':
      return planetEffectReadings(planet, state.turn)
    case 'resources':
      return resourceRows(planet)
    case 'production':
      return planet.colony ? productionRows(state, planet) : []
    case 'facilities':
      return siteFacilityReadings(planet, planet.id)
    case 'operations': {
      const output = colonyOutput(planet)
      return [
        {
          label: '인구 / 최소',
          value: `${planet.population} / ${output.minimum}`,
        },
        {
          label: '개발 면적',
          value: `${buildingSpace(planet)} / ${planet.space}`,
        },
        ...(planet.disaster === undefined
          ? [
              {
                label: '환경 한계',
                value:
                  planet.destroyAtTurn === undefined
                    ? planet.surveyed
                      ? `${planet.years.toLocaleString()}년`
                      : '미확인'
                    : `${daysUntil(baseLifetime(planet, state.turn).turns)}일`,
              },
            ]
          : []),
        {
          label: '자동운송',
          value: output.sharingRange > BALANCE.localSharingDistance ? '범위 확장' : '근거리',
        },
        ...(planet.drones === 'none'
          ? []
          : [{label: '드론', value: {awake: '활성', sleeping: '휴면'}[planet.drones]}]),
      ]
    }
    case 'survival':
      return []
  }
}
const planetRows = (state: GameState, planet: Planet, tab: ObservationTab): readonly Reading[] => {
  if (planet.belt === undefined) {
    return planetaryRows(state, planet, tab)
  }
  switch (tab) {
    case 'overview':
      return [
        {label: '천체 유형', value: '소행성대'},
        {
          label: '궤도 거리',
          value: `${planet.belt.inner.toFixed(2)}–${planet.belt.outer.toFixed(2)} AU`,
        },
      ]
    case 'effects':
      return planetEffectReadings(planet, state.turn)
    case 'resources':
      return resourceRows(planet)
    case 'operations':
    case 'production':
    case 'survival':
    case 'facilities':
      return []
  }
}
const planetReadings = (
  state: GameState,
  planet: Planet,
  tab: ObservationTab,
): readonly Reading[] => {
  if (!planetEnvironmentKnown(state, planet)) {
    if (planet.belt !== undefined) {
      return tab === 'overview' ? planetRows(state, planet, tab) : []
    }
    return tab === 'overview' && planet.formation !== null
      ? [...planetPhysics(planet).slice(0, 2), {label: '환경·자원', value: '정밀 분석 필요'}]
      : tab === 'overview'
        ? [{label: '상태', value: '정밀 분석 필요'}]
        : []
  }
  return planetRows(state, planet, tab)
}
const shipRows = (state: GameState, selection: string, tab: ObservationTab): readonly Reading[] => {
  if (state.mothership.kind !== 'ready') {
    return tab === 'overview' && state.mothership.kind === 'building'
      ? [
          {
            label: '상태',
            value: `모함 건조 중 ${state.mothership.progress}/${state.mothership.required}`,
          },
        ]
      : []
  }
  const module = selection in MODULES ? (selection as ModuleId) : null
  switch (tab) {
    case 'effects':
      return statusReadings(state)
    case 'facilities':
      return Object.entries(state.modules)
        .filter(([, count]) => count > 0)
        .map(([id, count]) => ({
          facilityId: id,
          label: MODULES[id as ModuleId].name,
          value: [
            `${String(count)}개`,
            state.paused.includes(id as ModuleId)
              ? '정지'
              : state.disabled.includes(id as ModuleId)
                ? '전력 중단'
                : '',
          ]
            .filter(Boolean)
            .join(' · '),
        }))
    case 'overview':
      return [
        {label: '인구', value: String(state.population + state.children)},
        ...Object.entries(state.professions)
          .filter(([, amount]) => amount > 0)
          .map(([id, amount]) => ({
            label: PROFESSION_NAMES[id as keyof typeof PROFESSION_NAMES],
            value: String(Number(amount.toFixed(2))),
          })),
        ...(state.training === null
          ? []
          : [
              {
                label: '직무 훈련',
                value: [
                  PROFESSION_NAMES[state.training.target],
                  state.training.amount,
                  '·',
                  `${state.training.progress}/${state.training.required}`,
                ].join(' '),
              },
            ]),
        {label: '선체 / 장갑', value: `${Math.round(state.hull)} / ${Math.round(state.armor)}`},
        ...(state.modules.shield > 0 ? [{label: '보호막', value: String(state.shields)}] : []),
        {
          label: '발전 / 필수 소비',
          value: `${formatDailyRate(state.generated)} · ${formatDailyRate(state.upkeep)}`,
        },
        ...(state.modules.battery > 0
          ? [
              {
                label: '에너지 비축 한도',
                value: String(state.modules.battery * BALANCE.batteryCapacity),
              },
            ]
          : []),
        ...(state.modules.observatory > 0
          ? [
              {label: '분석 거리', value: `${scannerCapability(state).range}`},
              {label: '분석 정밀도', value: String(scannerCapability(state).level)},
            ]
          : []),
      ]
    case 'resources':
      return RESOURCE_IDS.filter((id) => id !== 'rare' && state.cargo[id] > 0).map((id) => ({
        label: RESOURCE_NAMES[id],
        value: String(Math.floor(state.cargo[id])),
      }))
    case 'operations':
      return [
        {label: '구간', value: String(state.sections)},
        {
          label: '모듈 공간',
          value: `${moduleSpace(state)} / ${state.sections * BALANCE.moduleSectionSpace}`,
        },
        ...(module === null || state.modules[module] === 0
          ? []
          : [
              {label: '설치 수', value: String(state.modules[module])},
              ...RESOURCE_IDS.filter((id) => (moduleCost(state, module)[id] ?? 0) > 0).map(
                (id) => ({
                  label: `설치 ${RESOURCE_NAMES[id]}`,
                  value: String(moduleCost(state, module)[id]),
                }),
              ),
            ]),
        ...[
          ...(state.construction === null ? [] : [state.construction]),
          ...(state.constructionJobs ?? []),
        ].map((work) => ({
          label: constructionName(work.module),
          value: `${work.progress}/${work.required}`,
        })),
        ...state.disabled.map((id) => ({
          label: MODULES[id].name,
          value: '전력 중단',
          warning: true,
        })),
      ]
    case 'production':
    case 'survival':
      return []
  }
}
const survivalRows = (state: GameState): readonly Reading[] => {
  return state.research.active === null
    ? []
    : [
        {
          label: RESEARCH[state.research.active].name,
          value: `${state.research.progress[state.research.active]}/${RESEARCH[state.research.active].required}`,
        },
      ]
}
const travelReadings = (state: GameState, target: SystemId): readonly Reading[] => {
  const origin = currentSystem(state)
  const route = origin === null ? undefined : routeBetween(state, origin, target)
  const reach = warpReach(state, target)
  return route === undefined || origin === null
    ? []
    : [
        {
          label: '워프 거리',
          value: [
            reach.distance.toFixed(1),
            '/',
            reach.maximum.toFixed(1),
            ...(reach.reachable ? [] : ['· 초과']),
          ].join(' '),
          warning: !reach.reachable,
        },
        {label: '예상 항해', value: '0일'},
        {
          label: '워프 경로',
          value:
            route.progress >= route.required
              ? '확보'
              : `미확보 · ${route.progress}/${route.required}`,
        },
      ]
}
const systemContents = (
  state: GameState,
  system: SystemId,
  name: string,
  tab: ObservationTab,
): Observation => {
  const discovery = state.discoveries.find((entry) => entry.system === system)
  const level = discovery?.level ?? 0
  return {
    groups:
      level < DISCOVERY_LEVELS.planets
        ? []
        : state.planets
            .filter((planet) => planet.system === system)
            .filter(
              (planet) =>
                tab !== 'facilities' ||
                ((planet.surveyed || level >= DISCOVERY_LEVELS.environment) &&
                  planet.buildings.length > 0),
            )
            .map((planet) => ({
              id: planet.id,
              rows:
                planet.surveyed || level >= DISCOVERY_LEVELS.environment
                  ? planetRows(state, planet, tab)
                  : [],
              title: planet.name,
            }))
            .filter((group) => group.rows.length > 0),
    rows: [],
    title: name,
  }
}
const craftObservation = (craft: Craft, tab: ObservationTab): Observation => {
  return {
    rows:
      tab === 'overview'
        ? [
            {label: '종류', value: craft.role === 'scout' ? '탐사선' : '채집선'},
            {label: '상태', value: CRAFT_STATUS_NAMES[craft.status]},
            {label: '에너지', value: String(craft.energy)},
            ...(craft.remaining > 0
              ? [{label: '남은 일수', value: `${daysUntil(craft.remaining)}일`}]
              : []),
          ]
        : tab === 'resources'
          ? RESOURCE_IDS.filter((id) => craft.hold[id] > 0).map((id) => ({
              label: RESOURCE_NAMES[id],
              value: String(craft.hold[id]),
            }))
          : [],
    title: craft.name,
  }
}
const shipObservation = (state: GameState, selection: string, tab: ObservationTab): Observation => {
  return {
    rows: shipRows(state, selection, tab),
    title:
      state.mothership.kind === 'ready'
        ? selection in MODULES
          ? MODULES[selection as ModuleId].name
          : mothershipName(state)
        : '건조소',
  }
}
const systemOverview = (state: GameState, selection: string, system: SystemMarker): Observation => {
  const star = selection.startsWith('star:')
  const planets = state.planets.filter(
    (entry) =>
      entry.system === system.id && entry.belt === undefined && entry.satellite === undefined,
  )
  const physical = state.stars.find((entry) => entry.system === system.id)
  const discovery = state.discoveries.find((entry) => entry.system === system.id)
  const origin = currentSystem(state)
  const scanner = scannerCapability(state)
  if (discovery === undefined) {
    return {
      rows: [
        {label: '상태', value: '미분석'},
        ...travelReadings(state, system.id),
        ...(origin === null
          ? []
          : [
              {
                label: '거리',
                value: `${systemDistance(state, origin, system.id).toFixed(1)}`,
              },
            ]),
        {label: '분석 가능 거리', value: `${scanner.range}`},
      ],
      title: system.name,
    }
  }
  return {
    rows: [
      {
        label: '종류',
        value:
          star && physical !== undefined
            ? physical.kind === 'black-hole'
              ? '블랙홀'
              : `${physical.spectral}형 주계열성`
            : star
              ? '항성'
              : '항성계',
      },
      {
        label: '관측 행성',
        value: discovery.level >= 2 ? `${planets.length}개` : '미확인',
      },
      ...(physical === undefined
        ? []
        : stellarReadings({
            ...physical,
            id: `star:${system.id}`,
            name: system.name,
            system: system.id,
          }).slice(1)),
      ...(physical === undefined || physical.luminosity === 0
        ? []
        : [{label: '스노 라인', value: `${physical.snowLine.toFixed(2)} AU`}]),
      ...travelReadings(state, system.id),
      {label: '분석 정밀도', value: `${discovery.level} / 3`},
      {label: '현지 도착', value: discovery.visited ? '완료' : '미도착'},
    ],
    title: system.name + (star && physical?.kind !== 'black-hole' ? ' 항성' : ''),
  }
}
const systemObservation = (
  state: GameState,
  selection: string,
  view: ChartView,
  tab: ObservationTab,
): Observation => {
  const system = galaxyCatalog(state).byId.get(stellarSystemId(selection))
  if (system === undefined) {
    return {rows: [{label: '상태', value: '워프 항해 중'}], title: '항해'}
  }
  switch (tab) {
    case 'effects':
    case 'production':
    case 'resources':
    case 'facilities':
      return view === 'galaxy'
        ? systemContents(state, system.id, system.name, tab)
        : {rows: [], title: system.name}
    case 'overview':
    case 'operations':
    case 'survival':
      return systemOverview(state, selection, system)
  }
}
const stellarReadings = (body: StellarObject): readonly Reading[] => [
  {label: '종류', value: body.kind === 'black-hole' ? '블랙홀' : `${body.spectral}형 주계열성`},
  {label: '질량', value: `${body.mass.toFixed(2)} 태양 질량`},
  {label: '광도', value: `${body.luminosity.toFixed(LUMINOSITY_PRECISION)} 태양 광도`},
  ...(body.kind === 'black-hole'
    ? []
    : [{label: '표면 온도', value: `${body.temperature.toLocaleString()} K`}]),
  {label: '나이', value: `${body.age.toFixed(2)} 십억 년`},
  ...(body.orbit === undefined ? [] : [{label: '궤도 거리', value: `${body.orbit.toFixed(2)} AU`}]),
]
const readObservation = (
  state: GameState,
  selection: string,
  view: ChartView,
  tab: ObservationTab,
): Observation => {
  if (tab === 'survival') {
    return {rows: survivalRows(state), title: '생존'}
  }
  if (view === 'ship') {
    return shipObservation(state, selection, tab)
  }
  const station = stationHost(state, selection)
  if (station !== undefined) {
    return {
      rows:
        tab === 'overview'
          ? [{label: '종류', value: '우주정거장'}]
          : tab === 'facilities'
            ? siteFacilityReadings(station, selection)
            : [],
      title: stationName(station),
    }
  }
  const companion = selection.startsWith('star:')
    ? stellarObjects(state, stellarSystemId(selection))
        .slice(1)
        .find((star) => star.id === selection)
    : undefined
  if (companion !== undefined) {
    return {rows: tab === 'overview' ? stellarReadings(companion) : [], title: companion.name}
  }
  const owner = objectMothership(state, selection)
  if (owner?.shipId === selection) {
    const selected = selectMothership(state, owner.shipId)!
    return {rows: shipRows(selected, 'ship', tab), title: owner.shipName}
  }
  const craft = owner?.crafts.find((entry) => entry.id === selection)
  if (craft !== undefined) {
    return craftObservation(craft, tab)
  }
  const planet = state.planets.find((entry) => entry.id === selection)
  if (planet !== undefined) {
    return {rows: planetReadings(state, planet, tab), title: planet.name}
  }
  return systemObservation(state, selection, view, tab)
}

export const observation = (
  state: GameState,
  selection: string,
  view: ChartView,
  tab: ObservationTab,
): Observation => {
  const reading = readObservation(state, selection, view, tab)
  if ((view !== 'system' && view !== 'colony') || tab !== 'overview') {
    return reading
  }
  const planet = state.planets.find((entry) => entry.id === selection)
  const operations = planet?.surveyed === true ? planetRows(state, planet, 'operations') : []
  const rows = [...reading.rows, ...operations]
  return {...reading, rows: [...new Map(rows.map((row) => [row.label, row])).values()]}
}
