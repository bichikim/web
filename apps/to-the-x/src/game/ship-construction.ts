import {BALANCE} from './balance'
import {MODULES} from './catalog'
import {shipWorkEnergy} from './order-energy'
import {moduleCost} from './module-cost'
import {mothershipId} from './mothership-fleet'
import {shipBuildCapacity} from './construction-workforce'
import {
  isProductionModule,
  productionLevel,
  productionSlots,
  shipJobFacility,
} from './production-slots'
import {SETTINGS} from './settings/current'
import {moduleSpace, operating, spendableEnergy, spendResources} from './state'
import type {Failure, GameDraft, GameState, Order, ProductionModule} from './types'

type ShipWorkOrder = Extract<Order, {type: 'module' | 'craft' | 'mothership'}>
const shipWorkTarget = (order: ShipWorkOrder) =>
  order.type === 'module' ? order.module : order.type === 'craft' ? order.role : 'mothership'
const shipWorkAmount = (order: ShipWorkOrder) => {
  switch (order.type) {
    case 'module':
      return order.module === 'section' ? BALANCE.sectionWork : MODULES[order.module].work
    case 'craft':
      return SETTINGS.operations.craftWork
    case 'mothership':
      return SETTINGS.mothershipBuild.required
  }
}
const shipWorkCost = (state: GameState, order: ShipWorkOrder) => {
  switch (order.type) {
    case 'module':
      return moduleCost(state, order.module)
    case 'craft':
      return SETTINGS.actionCosts.craft
    case 'mothership':
      return SETTINGS.mothershipBuild.cost
  }
}
const openShipSlot = (state: GameState, facility: ProductionModule, capacity: number) => {
  const slots =
    facility === 'shipyard'
      ? productionSlots(state, facility)
      : Array.from({length: capacity}, (_, index) => index)
  const used = (state.constructionJobs ?? []).filter(
    (job) => shipJobFacility(job.module) === facility,
  )
  const legacy =
    state.construction !== null && shipJobFacility(state.construction.module) === facility
  if (used.length + Number(legacy) >= capacity) {
    return undefined
  }
  return slots.find(
    (slot) =>
      !state.constructionJobs?.some(
        (job) => shipJobFacility(job.module) === facility && job.slot === slot,
      ) &&
      !(
        slot === 0 &&
        state.construction !== null &&
        shipJobFacility(state.construction.module) === facility
      ),
  )
}

export const startShipConstruction = (state: GameDraft, order: ShipWorkOrder): Failure | null => {
  const module = shipWorkTarget(order)
  const facility = shipJobFacility(module)
  const upgrade = order.type === 'module' ? order.slot : undefined
  const capacity = facility === 'shipyard' ? state.modules.shipyard : shipBuildCapacity(state)
  if (
    state.hull <= 0 ||
    module === 'construction-yard' ||
    capacity === 0 ||
    (facility === 'shipyard' && !operating(state, facility))
  ) {
    return 'unavailable'
  }
  const jobs = state.constructionJobs ?? []
  const slot = openShipSlot(state, facility, capacity)
  if (slot === undefined) {
    return 'busy'
  }
  if (upgrade !== undefined) {
    if (!isProductionModule(module) || !productionSlots(state, module).includes(upgrade)) {
      return 'unavailable'
    }
    if (productionLevel(state, module, upgrade) >= SETTINGS.development.maxFacilityLevel) {
      return 'completed'
    }
    if (jobs.some((job) => job.module === module && job.upgrade === upgrade)) {
      return 'busy'
    }
  }
  return reserveWork(state, order, slot)
}

const reserveWork = (state: GameDraft, order: ShipWorkOrder, slot: number): Failure | null => {
  const module = shipWorkTarget(order)
  const upgrade = order.type === 'module' ? order.slot : undefined
  const jobs = state.constructionJobs ?? []
  const pending = jobs.filter((job) => job.upgrade === undefined).map((job) => job.module)
  if (state.construction !== null) {
    pending.push(state.construction.module)
  }
  const projected = {
    ...state,
    modules: {...state.modules},
    sections: state.sections,
  }
  for (const item of pending) {
    if (item === 'section') {
      projected.sections += 1
    } else if (item !== 'scout' && item !== 'miner' && item !== 'mothership') {
      projected.modules[item] += 1
    }
  }
  if (
    order.type === 'module' &&
    order.module !== 'section' &&
    upgrade === undefined &&
    moduleSpace(projected) + MODULES[order.module].space >
      state.sections * BALANCE.moduleSectionSpace
  ) {
    return 'capacity'
  }
  if (spendableEnergy(state) < shipWorkEnergy(module)) {
    return 'no-energy'
  }
  const costState =
    upgrade !== undefined && isProductionModule(module)
      ? {
          ...projected,
          modules: {
            ...projected.modules,
            [module]:
              SETTINGS.development.basicModuleCount + productionLevel(state, module, upgrade) - 1,
          },
        }
      : projected
  const cost = shipWorkCost(costState, order)
  if (!spendResources(state, cost)) {
    return 'no-stock'
  }
  const required = shipWorkAmount(order)
  state.constructionJobs = [
    ...jobs,
    {
      id: `production:${mothershipId(state)}:${shipJobFacility(module)}:${slot}`,
      module,
      progress: 0,
      required,
      slot,
      ...(upgrade === undefined ? {} : {upgrade}),
    },
  ]
  return null
}
