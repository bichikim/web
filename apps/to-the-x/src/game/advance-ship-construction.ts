import {BALANCE} from './balance'
import {completeCraft} from './complete-craft'
import {completeOnboardMothership, constructionRate} from './departure'
import {activeShipBuildJobs, shipBuildCapacity} from './construction-workforce'
import {commanderMultiplier} from './commanders'
import {mothershipId} from './mothership-fleet'
import {shipWorkEnergy} from './order-energy'
import {constructionName} from './orders'
import {
  isProductionModule,
  productionLevel,
  productionSlots,
  shipJobFacility,
} from './production-slots'
import {operating, record} from './state'
import type {Construction, GameDraft} from './types'

const finish = (state: GameDraft, module: Construction['module'], slot?: number): void => {
  if (slot !== undefined && isProductionModule(module)) {
    state.productionLevels ??= {}
    state.productionLevels[module] = productionSlots(state, module).map(
      (index) => productionLevel(state, module, index) + Number(index === slot),
    )
  } else if (module === 'section') {
    state.sections += 1
  } else if (module === 'mothership') {
    completeOnboardMothership(state)
    return
  } else if (module === 'scout' || module === 'miner') {
    completeCraft(state, module, state.turn)
  } else {
    state.modules[module] += 1
    if (module === 'hydroponics') {
      state.garden += BALANCE.gardenSeed
    }
  }
  record(state, `${constructionName(module)} 작업을 완료했다.`, 'discovery')
}

const advance = (
  state: GameDraft,
  job: NonNullable<GameDraft['constructionJobs']>[number],
  rate: number,
  fast: boolean,
) => {
  const energy = shipWorkEnergy(job.module)
  if (rate <= 0 || state.energy < energy || state.pausedTasks.includes(job.id)) {
    return [job]
  }
  state.energy -= energy
  job.progress = fast
    ? job.required
    : job.progress + rate / (state.shortage > 0 ? BALANCE.workShortageRatio : 1)
  if (job.progress < job.required) {
    return [job]
  }
  finish(state, job.module, job.upgrade)
  return []
}

export const advanceShipConstruction = (state: GameDraft, fast = false): void => {
  if (state.mothership.kind !== 'ready' || state.hull <= 0) {
    return
  }
  const old = state.construction
  const active = new Set(activeShipBuildJobs(state).map(({id}) => id))
  const buildRate =
    constructionRate(state) * commanderMultiplier(state, 'chief', mothershipId(state))
  if (old !== null) {
    const facility = shipJobFacility(old.module)
    const powered =
      facility === 'shipyard'
        ? state.modules.shipyard === 0 || operating(state, facility)
        : shipBuildCapacity(state) > 0
    const legacy = {...old, id: 'construction', slot: 0}
    const [pending] = advance(
      state,
      legacy,
      powered ? (facility === 'shipyard' ? constructionRate(state) : buildRate) : 0,
      fast,
    )
    state.construction =
      pending === undefined
        ? null
        : {module: pending.module, progress: pending.progress, required: pending.required}
  }
  if (state.constructionJobs === undefined) {
    return
  }
  const baseRate = constructionRate(state)
  const jobs = state.constructionJobs.map((job) => {
    const module = shipJobFacility(job.module)
    const rate =
      module === 'shipyard'
        ? operating(state, module) && job.slot < state.modules[module]
          ? baseRate * productionLevel(state, module, job.slot)
          : 0
        : active.has(job.id)
          ? buildRate
          : 0
    return {job, rate}
  })
  state.constructionJobs = jobs.flatMap(({job, rate}) => advance(state, job, rate, fast))
}
