import {mothershipId, selectMothership} from './mothership-fleet'
import {isOrderReserved} from './is-order-reserved'
import {planetDestroyed} from './planet-disaster'
import {respondExploration} from './respond-exploration'
import {orderEnergy} from './order-energy'
import {applyTaskControl} from './apply-task-control'
import {analyzeSystem, type ExecutionMode} from './discovery'
import {startMothership} from './departure'
import {BALANCE} from './balance'
import {SETTINGS} from './settings/current'
import {applyAction} from './actions'
import {MODULES} from './catalog'
import {normalizeWorkforce} from './facility-workforce'
import {normalizeCrew} from './crew-professions'
import {startTraining, transferResources} from './crew-orders'
import {dismantleModule} from './dismantle-module'
import {startGroundCraft} from './ground-construction'
import {facilityHost, isStationOrder} from './orbital-station'
import {startShipConstruction} from './ship-construction'
import {reservedHangarBerths} from './craft-construction'
import {
  copyGame,
  currentSystem,
  operating,
  populationCapacity,
  record,
  spendableEnergy,
  spendEnergy,
  spendResources,
} from './state'
import type {Failure, GameDraft, GameResult, GameState, Order} from './types'

export const MAXIMUM_PENDING_ORDERS = 16
const sendAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'send'
    }
  >,
): Failure | null => {
  if (state.location.kind === 'warp') {
    return 'unavailable'
  }
  const planet = state.planets.find((entry) => entry.id === order.planet)
  if (
    planet === undefined ||
    planet.system !== currentSystem(state) ||
    planetDestroyed(planet, state.turn)
  ) {
    return 'unavailable'
  }
  if (order.job === 'survey' && !operating(state, 'exploration')) {
    return 'unavailable'
  }
  if (
    !Number.isSafeInteger(order.allocation ?? BALANCE.defaultHarvestEnergy) ||
    (order.allocation ?? BALANCE.defaultHarvestEnergy) < 1 ||
    (order.allocation ?? BALANCE.defaultHarvestEnergy) > BALANCE.vesselEnergy
  ) {
    return 'unavailable'
  }
  const selected = state.crafts.filter((craft) => order.crafts.includes(craft.id))
  const ready = selected.filter(
    (craft) =>
      craft.status === 'docked' &&
      (order.job === 'survey' ? craft.role === 'scout' : craft.role === 'miner'),
  )
  if (
    !order.partial &&
    (ready.length !== order.crafts.length || new Set(order.crafts).size !== order.crafts.length)
  ) {
    return 'unavailable'
  }
  if (ready.length === 0) {
    return 'unavailable'
  }
  if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
    return 'no-energy'
  }
  for (const craft of ready) {
    craft.status = 'outbound'
    craft.planet = planet.id
    craft.remaining = 1
    craft.job = order.job
    craft.sustainable = order.sustainable
    craft.allocation = order.allocation ?? BALANCE.defaultHarvestEnergy
  }
  return null
}
const returnAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'return'
    }
  >,
): Failure | null => {
  const craft = state.crafts.find((entry) => entry.id === order.craft)
  if (craft === undefined || craft.status !== 'working') {
    return 'unavailable'
  }
  if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
    return 'no-energy'
  }
  craft.status = 'returning'
  craft.remaining = 1
  return null
}
const abandonAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'abandon'
    }
  >,
): Failure | null => {
  const craft = state.crafts.find((entry) => entry.id === order.craft)
  if (craft === undefined || craft.status === 'abandoned') {
    return 'unavailable'
  }
  craft.status = 'abandoned'
  record(state, `${craft.name}을 남기기로 결정했다.`, 'warning')
  return null
}
const craftAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'craft'
    }
  >,
): Failure | null => {
  if (reservedHangarBerths(state) >= state.modules.hangar * BALANCE.hangarCapacity) {
    return 'capacity'
  }
  return order.planet === undefined
    ? startShipConstruction(state, order)
    : startGroundCraft(state, order)
}
const researchAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'research'
    }
  >,
): Failure | null => {
  if (
    state.research.completed.includes(order.research) ||
    state.research.active === order.research
  ) {
    return 'completed'
  }
  if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
    return 'no-energy'
  }
  state.research.active = order.research
  return null
}
const repairAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'repair'
    }
  >,
): Failure | null => {
  if (
    state.hull >= BALANCE.shipMaxHealth &&
    state.armor >= BALANCE.shipMaxHealth &&
    state.damaged.length === 0
  ) {
    return 'completed'
  }
  if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
    return 'no-energy'
  }
  if (!spendResources(state, SETTINGS.actionCosts.repair)) {
    return 'no-stock'
  }
  state.armor = Math.min(BALANCE.shipMaxHealth, state.armor + BALANCE.armorRepair)
  state.hull = Math.min(BALANCE.shipMaxHealth, state.hull + BALANCE.hullRepair)
  state.damaged.shift()
  return null
}
const priorityAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'priority'
    }
  >,
): Failure | null => {
  if (state.modules[order.module] === 0) {
    return 'unavailable'
  }
  if (state.priority[0] === order.module) {
    return 'completed'
  }
  state.priority = [order.module, ...state.priority.filter((id) => id !== order.module)]
  return null
}
const birthAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'birth'
    }
  >,
): Failure | null => {
  if (state.birthPolicy === order.policy) {
    return 'completed'
  }
  state.birthPolicy = order.policy
  return null
}
const respondAction = (
  state: GameDraft,
  order: Extract<
    Order,
    {
      readonly type: 'respond'
    }
  >,
): Failure | null => {
  if (state.event === null) {
    return 'unavailable'
  }
  if (order.choice === 'assist') {
    if (state.event !== 'refugees') {
      return 'unavailable'
    }
    if (state.population + state.children + BALANCE.refugeePopulation > populationCapacity(state)) {
      return 'capacity'
    }
    if (!spendResources(state, SETTINGS.actionCosts.assist)) {
      return 'no-stock'
    }
    state.population += BALANCE.refugeePopulation
    record(
      state,
      '먼저 떠났던 동족 12명을 받아들였다. 생존은 누구까지 책임지는 일일까?',
      'discovery',
    )
  } else if (order.choice === 'study') {
    if (state.event !== 'archive') {
      return 'unavailable'
    }
    if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
      return 'no-energy'
    }
    state.research.progress.navigation += 15
    record(
      state,
      '폐허의 항해 기록을 복원했다. 목적지는 사라져도 여정의 지식은 남는다.',
      'discovery',
    )
  } else if (order.choice === 'engage') {
    if (state.event !== 'drones') {
      return 'unavailable'
    }
    if (!spendEnergy(state, orderEnergy(state, order).immediate)) {
      return 'no-energy'
    }
    const planet = state.planets.find(
      (entry) => entry.system === currentSystem(state) && entry.drones !== 'none',
    )
    if (planet !== undefined) {
      planet.drones = 'none'
    }
    state.armor = Math.max(0, state.armor - BALANCE.droneArmorCost)
    record(state, '장갑을 희생해 드론의 제어 장치를 무력화했다.', 'discovery')
  }
  state.event = null
  return null
}
const applyWorkforceOrder = (state: GameDraft, order: Order): Failure | null => {
  switch (order.type) {
    case 'dismantle-module':
      return dismantleModule(state, order.module)
    case 'train':
      return startTraining(state, order)
    case 'toggle-module':
      if (
        state.modules[order.module] === 0 ||
        state.paused.includes(order.module) === !order.enabled
      ) {
        return 'unavailable'
      }
      state.paused = order.enabled
        ? state.paused.filter((id) => id !== order.module)
        : [...state.paused, order.module]
      return null
    case 'transfer':
      return transferResources(state, order)
    default:
      return 'unavailable'
  }
}
const applyFleetOrder = (state: GameDraft, order: Order, mode: ExecutionMode): Failure | null => {
  switch (order.type) {
    case 'task-control':
      return applyTaskControl(state, order.task, order.action)
    case 'mothership':
      return order.fromShip
        ? startShipConstruction(state, order)
        : startMothership(state, order.planet)
    case 'analyze':
      return analyzeSystem(state, order.target, mode)
    case 'respond-exploration':
      return respondExploration(state, order.event, order.choice, mode)
    case 'send':
      return sendAction(state, order)
    case 'return':
      return returnAction(state, order)
    case 'abandon':
      return abandonAction(state, order)
    case 'craft':
      return craftAction(state, order)
    case 'research':
      return researchAction(state, order)
    case 'repair':
      return repairAction(state, order)
    case 'priority':
      return priorityAction(state, order)
    case 'birth':
      return birthAction(state, order)
    case 'respond':
      return respondAction(state, order)
    default:
      return ['train', 'toggle-module', 'dismantle-module', 'transfer'].includes(order.type)
        ? applyWorkforceOrder(state, order)
        : applyAction(state, order)
  }
}
const positiveAmount = (order: Order) => {
  const amount = 'amount' in order ? order.amount : 'population' in order ? order.population : 1
  return Number.isSafeInteger(amount) && amount > 0 && amount <= BALANCE.maxOrderAmount
}
const executeLocalOrder = (
  input: GameState,
  order: Order,
  mode: ExecutionMode = 'commit',
): GameResult => {
  if (input.phase === 'lost') {
    return {ok: false, reason: 'completed'}
  }
  if (
    input.mothership.kind !== 'ready' &&
    ![
      'mothership',
      'respond-exploration',
      'facility',
      'station',
      'manage-facility',
      'research',
      'restore',
      'task-control',
    ].includes(order.type)
  ) {
    return {ok: false, reason: 'no-mothership'}
  }
  if (!positiveAmount(order)) {
    return {ok: false, reason: 'unavailable'}
  }
  const state = copyGame(input)
  const reason = applyFleetOrder(state, order, mode)
  if (reason === null) {
    state.planets = state.planets.map(normalizeWorkforce)
    normalizeCrew(state)
  }
  return reason === null ? {ok: true, state} : {ok: false, reason}
}
export const executeOrder = (
  input: GameState,
  order: Order,
  mode: ExecutionMode = 'commit',
): GameResult => {
  if (isStationOrder(order)) {
    return executeLocalOrder(input, order, mode)
  }
  const id = mothershipId(input)
  const eventShip =
    order.type === 'respond-exploration'
      ? input.explorations?.find((event) => event.id === order.event)?.ship
      : undefined
  const focused = selectMothership(input, order.ship ?? eventShip ?? id)
  if (focused === null) {
    return {ok: false, reason: 'unavailable'}
  }
  const result = executeLocalOrder(focused, order, mode)
  return result.ok ? {ok: true, state: selectMothership(result.state, id)!} : result
}
export interface OrderPreview {
  readonly after: GameState
  readonly before: GameState
  readonly order: Order
}
export interface OrderProjection {
  readonly state: GameState
  readonly orders: readonly OrderPreview[]
}
/** Sequential snapshots also resolve implicit targets after earlier reservations. */
export const previewOrders = (input: GameState): OrderProjection =>
  input.orders.reduce<OrderProjection>(
    (projection, order) => {
      const result = executeOrder(projection.state, order, 'preview')
      const after = result.ok ? result.state : projection.state
      return {
        orders: [...projection.orders, {after, before: projection.state, order}],
        state: after,
      }
    },
    {orders: [], state: {...input, orders: []}},
  )
export const projectOrders = (input: GameState): GameState => previewOrders(input).state
export const queueOrder = (state: GameState, order: Order): GameResult => {
  if (state.orders.length >= MAXIMUM_PENDING_ORDERS || isOrderReserved(state, order)) {
    return {ok: false, reason: 'busy'}
  }
  const result = executeOrder(projectOrders(state), order, 'preview')
  return result.ok ? {ok: true, state: {...state, orders: [...state.orders, order]}} : result
}
export const cancelOrder = (state: GameState, index: number): GameState => ({
  ...state,
  orders: state.orders.filter((_, position) => position !== index),
})
export const constructionName = (module: NonNullable<GameState['construction']>['module']) =>
  module === 'section'
    ? '원통 구간 증축'
    : module === 'mothership'
      ? '모함 건조'
      : module === 'scout'
        ? '탐사선'
        : module === 'miner'
          ? '채집선'
          : MODULES[module].name
