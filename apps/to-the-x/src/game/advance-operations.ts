import {advanceShipConstruction} from './advance-ship-construction'
import {applyResearch} from './apply-research'
import {RESEARCH} from './catalog'
import {advanceCrafts, completeCraftMissions} from './crafts'
import type {CraftColonyPower} from './craft-supply'
import {advanceEconomy, researchCapacity} from './economy'
import {advanceBase} from './advance-base'
import {commanderMultiplier} from './commanders'
import {advanceMothership} from './departure'
import {trainCrew} from './crew-professions'
import {record} from './state'
import type {GameDraft} from './types'

const advanceDevelopment = (state: GameDraft, fast = false) => {
  advanceShipConstruction(state, fast)
  const completed = state.research.completed.length
  for (const id of Object.keys(RESEARCH) as (keyof typeof RESEARCH)[]) {
    if (
      state.research.progress[id] >= RESEARCH[id].required &&
      !state.research.completed.includes(id)
    ) {
      state.research.completed.push(id)
      if (state.research.active === id) {
        state.research.active = null
      }
      record(state, `${RESEARCH[id].name} 연구 완료.`, 'discovery')
    }
  }
  if (state.research.completed.length !== completed) {
    Object.assign(state, applyResearch(state))
  }
}

export const completeDevelopmentWork = (
  state: GameDraft,
  scope: 'all' | 'ship',
  power: CraftColonyPower,
): void => {
  completeCraftMissions(state, power)
  const {active} = state.research
  if (active !== null && !state.sharedPausedTasks.includes(`research:${active}`)) {
    const baseResearch =
      scope === 'ship'
        ? 0
        : state.planets.reduce(
            (total, planet) =>
              total +
              advanceBase(
                planet,
                state.birthPolicy,
                0,
                commanderMultiplier(state, 'economy', planet.id),
              ).research *
                commanderMultiplier(state, 'science', planet.id),
            0,
          )
    if (researchCapacity(state, baseResearch) > 0) {
      state.research.progress[active] = RESEARCH[active].required
    }
  }
  trainCrew(state, true)
  advanceMothership(state, power, true)
  advanceDevelopment(state, true)
}
/** Committed economic work; starts no new player commands or encounters. */
export const advanceOperations = (
  state: GameDraft,
  scope: 'all' | 'ship' = 'all',
  power?: CraftColonyPower,
  harvested: ReadonlyMap<string, number> = advanceCrafts(state, power),
) => {
  advanceEconomy(state, harvested, scope)
  if (scope === 'all') {
    power?.forEach((budget) => {
      budget.reservedConsumables = 0
    })
  }
  trainCrew(state)
  advanceMothership(state, power)
  advanceDevelopment(state)
}
