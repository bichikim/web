import {BALANCE} from './balance'
import {daysUntil, formatDailyRate} from './journey-time'
import {isProductionModule, productionLevel, productionModuleName} from './production-slots'
import {generateMothershipName} from './generation/mothership-name'
import {mothershipName, selectMothership} from './mothership-fleet'
import {galaxyCatalog} from './generation/galaxy'
import {type TaskProgress, taskProgress} from './task-progress'
import {
  FACILITIES,
  FACILITY_CHANGE_NAMES,
  MODULES,
  PROFESSION_NAMES,
  RESEARCH,
  RESOURCE_NAMES,
} from './catalog'
import {type GameState, type Order, TASK_ACTION_NAMES} from './types'
import {facilityHost, stationHost, stationName} from './orbital-station'
export const systemName = (state: Pick<GameState, 'seed' | 'galaxy'>, id: string) =>
  galaxyCatalog(state).byId.get(id)?.name ?? id
export const planetName = (state: GameState, id: string) => {
  const station = stationHost(state, id)
  return station === undefined
    ? (state.planets.find((entry) => entry.id === id)?.name ??
        (id.startsWith('star:') ? systemName(state, id.slice('star:'.length)) : id))
    : stationName(station)
}
const explorationOrderName = (state: GameState, eventId: string, choiceId: string) => {
  const event = state.explorations?.find((entry) => entry.id === eventId)
  return event?.state.kind === 'ready'
    ? (event.state.story.choices.find((choice) => choice.id === choiceId)?.text ?? event.name)
    : (event?.name ?? '')
}
const craftName = (state: GameState, id: string) =>
  state.crafts.find((craft) => craft.id === id)?.name ?? id
const buildingName = (state: GameState, planet: string, id: string) => {
  const building = facilityHost(state, planet)?.buildings.find((entry) => entry.id === id)
  return building === undefined ? id : `${FACILITIES[building.kind].name} ${id.split(':').at(-1)}`
}
const baseName = (state: GameState) =>
  state.location.kind === 'orbit' ? planetName(state, state.location.planet) : locationName(state)
const facilityOrderName = (state: GameState, order: Order): string => {
  switch (order.type) {
    case 'manage-facility':
      return [
        FACILITY_CHANGE_NAMES[order.action],
        '→',
        planetName(state, order.planet),
        '·',
        buildingName(state, order.planet, order.building),
      ].join(' ')
    case 'facility':
      return `${FACILITIES[order.facility].name} 건설 → ${planetName(state, order.planet)}`
    default:
      return ''
  }
}
const logisticsOrderName = (state: GameState, order: Order): string => {
  switch (order.type) {
    case 'train': {
      const source = order.source === 'population' ? '일반 인구' : PROFESSION_NAMES[order.source]
      return `${source} → ${PROFESSION_NAMES[order.target]} ${order.amount}명 직무 전환 · 모함 아크`
    }
    case 'transfer': {
      const from = order.direction === 'to-ship' ? planetName(state, order.planet) : '모함 아크'
      const to = order.direction === 'to-ship' ? '모함 아크' : planetName(state, order.planet)
      const resource = order.resource === 'population' ? '인구' : RESOURCE_NAMES[order.resource]
      return `${resource} ${order.amount} 이송 · ${from} → ${to}`
    }
    case 'toggle-module':
      return `${MODULES[order.module].name} ${order.enabled ? '가동' : '정지'} → 모함 아크`
    default:
      return ''
  }
}
const developmentOrderName = (state: GameState, order: Order): string => {
  switch (order.type) {
    case 'station':
      return `우주정거장 건설 → ${planetName(state, order.planet)}`
    case 'mothership':
      return `모함 아크 건조 → ${order.planet === undefined ? baseName(state) : planetName(state, order.planet)}`
    case 'research':
      return `${RESEARCH[order.research].name} 연구`
    case 'settle':
      return `${planetName(state, order.planet)}에 ${order.population}명 정착`
    case 'manage-facility':
    case 'facility':
      return facilityOrderName(state, order)
    case 'reclaim':
      return `행성 개발 면적 확장 → ${planetName(state, order.planet)}`
    case 'restore':
      return `생태 복원 → ${planetName(state, order.planet)}`
    case 'repair':
      return '선체·장갑·모듈 수리 → 모함 아크'
    case 'respond':
      return {
        assist: '동족 구조',
        engage: '드론 제어 장치 무력화',
        leave: '관여하지 않고 계속',
        study: '기록 연구',
      }[order.choice]
    case 'priority':
      return `${MODULES[order.module].name} 전력 우선 공급 → 모함 아크`
    case 'birth':
      return order.policy === 'grow' ? '출생 장려' : '현재 인구 유지'
    default:
      return logisticsOrderName(state, order)
  }
}
const moduleOrderName = (state: GameState, order: Extract<Order, {type: 'module'}>): string => {
  const {module, slot} = order
  if (slot !== undefined && isProductionModule(module)) {
    const level = productionLevel(state, module, slot)
    return `${productionModuleName(state, module, slot)} → Lv${level + 1} → 모함 아크`
  }
  const action = module === 'section' ? '원통 구간 증축' : `${MODULES[module].name} 설치`
  return `${action} → 모함 아크`
}
const craftOrderName = (state: GameState, order: Extract<Order, {type: 'craft'}>): string => {
  const name = order.role === 'scout' ? '탐사선' : '채집선'
  const destination = order.planet === undefined ? '모함 아크' : planetName(state, order.planet)
  return `${name} 건조 → ${destination}`
}
const localOrderName = (state: GameState, order: Order): string => {
  switch (order.type) {
    case 'respond-exploration':
      return explorationOrderName(state, order.event, order.choice)
    case 'task-control': {
      const task = taskProgress(state).find((entry) => entry.id === order.task)
      return `${TASK_ACTION_NAMES[order.action]} · ${task === undefined ? order.task : taskName(state, task)}`
    }
    case 'analyze':
      return `항성계 분석 → ${systemName(state, order.target)}`
    case 'route':
      return `경로 확보 → ${systemName(state, order.target)}`
    case 'warp':
      return `${order.force ? '강행 워프' : '워프'} → ${systemName(state, order.target)}`
    case 'move':
      return `항해 → ${planetName(state, order.planet)}`
    case 'send': {
      const job = order.job === 'survey' ? '탐사' : `${RESOURCE_NAMES[order.job]} 채집`
      return [
        `${job} 지시`,
        '·',
        order.crafts.map((id) => craftName(state, id)).join(', '),
        '→',
        planetName(state, order.planet),
      ].join(' ')
    }
    case 'return':
      return `${craftName(state, order.craft)} 귀환 → 모함 아크`
    case 'abandon':
      return `${craftName(state, order.craft)} 남기기`
    case 'module':
      return moduleOrderName(state, order)
    case 'dismantle-module':
      return `모듈 철거 → ${MODULES[order.module].name}`
    case 'craft':
      return craftOrderName(state, order)
    default:
      return developmentOrderName(state, order)
  }
}
export const taskName = (state: GameState, task: TaskProgress): string =>
  `${task.prefix ?? ''}${orderName(state, task.order)}`
export const locationName = (state: GameState) => {
  const {location} = state
  if (location.kind === 'warp') {
    return `${systemName(state, location.to)} 워프 중 · ${daysUntil(location.remaining)}일`
  }
  if (location.kind === 'cruise') {
    return `${planetName(state, location.target)} 항해 중`
  }
  return `${systemName(state, location.system)} / ${planetName(state, location.planet)}`
}
export const encounterText = (event: GameState['event']) =>
  event === 'refugees'
    ? '먼저 떠난 동족의 구조 신호다. 12명을 받아들이려면 식량 10이 필요하다. 살아남았다는 사실만으로 그들을 지나칠 수 있을까?'
    : event === 'archive'
      ? '사라진 문명의 항해 기록이 발견됐다. 에너지 8로 자료를 복원할 수 있다. 그들도 한때 영원을 약속했을까?'
      : `잠든 드론이 저장고를 지킨다. 채집 에너지를 ${formatDailyRate(BALANCE.droneThreshold)} 이하로 제한하면 ` +
        '조용히 자원을 얻는다. 에너지 18·장갑 20을 투자해 제어 장치를 무력화할 수도 있다.'

export const orderName = (state: GameState, order: Order): string => {
  const selected = order.ship === undefined ? state : (selectMothership(state, order.ship) ?? state)
  if (order.type === 'mothership' && order.fromShip) {
    return `모함 건조 → ${mothershipName(selected)}`
  }
  if (order.type === 'mothership' && selected.mothership.kind === 'ready') {
    const name = generateMothershipName(selected.seed, selected.nextMothership ?? 2)
    const base =
      order.planet === undefined ? baseName(selected) : planetName(selected, order.planet)
    return `${name} 건조 → ${base}`
  }
  const name = mothershipName(selected)
  const result = localOrderName(selected, order).replaceAll('모함 아크', name)
  return order.ship !== undefined && !result.includes(name) ? `${name} → ${result}` : result
}
