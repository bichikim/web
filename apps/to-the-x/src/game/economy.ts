import {populationChangeAfterEffects} from './status-effects'
import {populationMinimum} from './population-minimum'
import {colonyOutput, lifeDemand} from './facilities'
import {normalizeWorkforce} from './facility-workforce'
import {applyShipProduction, shipProduction} from './ship-production'
import {freeCrew, loseCrew, normalizeCrew} from './crew-professions'
import {recoverConsumption} from './core/recover-consumption'
import {naturalFoodChange} from './natural-food-change'
import {naturalChange} from './core/natural-change'
import {advanceBase} from './advance-base'
import {commanderMultiplier} from './commanders'
import {mothershipId} from './mothership-fleet'
export {colonyOutput, lifeDemand} from './facilities'
import {BALANCE} from './balance'
import {
  availableResource,
  cargoCapacity,
  cargoSpace,
  copyGame,
  operating,
  record,
  spendResources,
  totalPopulation,
} from './state'
import type {GameDraft, GameState} from './types'
export {prepareEnergy} from './prepare-energy'
const advanceBases = (state: GameDraft, harvested: ReadonlyMap<string, number>) => {
  let research = 0
  state.planets = state.planets.map((planet) => {
    const result = advanceBase(
      planet,
      state.birthPolicy,
      harvested.get(planet.id) ?? 0,
      commanderMultiplier(state, 'economy', planet.id),
    )
    research += result.research * commanderMultiplier(state, 'science', planet.id)
    if (!result.supported && planet.population > result.planet.population) {
      record(state, `${planet.name}의 생활 조건이 부족해 인구가 감소했다.`, 'warning')
    }
    return normalizeWorkforce(result.planet)
  })
  return research
}
const crewFoodDemand = (state: GameState) => lifeDemand(state.population + state.children)
export const researchCapacity = (state: GameState, baseResearch = 0): number => {
  const laboratories = operating(state, 'laboratory') ? state.modules.laboratory : 0
  return (
    baseResearch +
    Math.min(laboratories * 2, freeCrew(state, 'researcher') / BALANCE.researchPersonnel) *
      commanderMultiplier(state, 'science', mothershipId(state))
  )
}
const advanceCrew = (state: GameDraft) => {
  if (state.mothership.kind !== 'ready' || state.hull <= 0) {
    return
  }
  const populationBefore = state.population + state.children
  applyShipProduction(state, shipProduction(state))
  const food = crewFoodDemand(state)
  const supplied = availableResource(state, 'food') >= food && state.lifeSupported
  const consumed = Math.min(food, availableResource(state, 'food'))
  spendResources(state, {food: consumed})
  const recovery = operating(state, 'recycler')
    ? state.upgrades.includes('recycling')
      ? BALANCE.recyclingRatio + BALANCE.upgradedRecyclingRatio
      : BALANCE.recyclingRatio
    : 0
  const recovered = recoverConsumption({food: consumed}, recovery)['food-source'] ?? 0
  state.sources.food += Math.min(recovered, Math.max(0, cargoCapacity(state) - cargoSpace(state)))
  const growth = operating(state, 'hydroponics')
    ? state.modules.hydroponics * BALANCE.gardenGrowth
    : 0
  state.garden = Math.min(
    state.modules.hydroponics * BALANCE.gardenCapacity,
    Math.max(
      0,
      state.garden +
        naturalFoodChange({
          deposits: {food: state.garden},
          naturalFood: {
            capacity: state.modules.hydroponics * BALANCE.gardenCapacity,
            minimum: state.modules.hydroponics * BALANCE.gardenMinimum,
          },
          regeneration: growth,
        }),
    ),
  )
  state.shortage = supplied ? 0 : state.shortage + 1
  if (!supplied) {
    record(state, `생활 공급 부족 ${state.shortage}턴. 생산 효율이 낮아진다.`, 'warning')
    if (state.shortage >= BALANCE.shortageThreshold) {
      loseCrew(state, BALANCE.shortageDeaths)
    }
  }
  if (
    state.population + state.children > 0 &&
    state.population + state.children < populationMinimum(BALANCE.shipHabitat)
  ) {
    loseCrew(state, BALANCE.populationDecay)
  }
  if (
    state.birthPolicy === 'grow' &&
    supplied &&
    naturalChange({
      amount: state.population + state.children,
      decay: 2,
      growth: 1,
      minimum: populationMinimum(BALANCE.shipHabitat),
    }) > 0 &&
    state.population + state.children <
      BALANCE.habitatCapacity + state.modules.habitat * BALANCE.habitatCapacity
  ) {
    state.children += 1
  }
  const change = state.population + state.children - populationBefore
  const blocked = change - populationChangeAfterEffects(change, state)
  const children = Math.min(state.children, blocked)
  state.children -= children
  loseCrew(state, blocked - children)
  state.growth = state.children > 0 ? state.growth + 1 : 0
  if (state.growth >= BALANCE.birthMaturityTurns && state.children > 0) {
    state.population += state.children
    record(state, `${state.children}명이 성장해 노동력에 편입되었다.`)
    state.children = 0
    state.growth = 0
  }
}
export const advanceEconomy = (
  state: GameDraft,
  harvested: ReadonlyMap<string, number> = new Map(),
  scope: 'all' | 'ship' = 'all',
) => {
  normalizeCrew(state)
  state.planets = state.planets.map(normalizeWorkforce)
  const baseResearch = scope === 'all' ? advanceBases(state, harvested) : 0
  advanceCrew(state)
  normalizeCrew(state)
  if (
    state.research.active !== null &&
    !state.sharedPausedTasks.includes(`research:${state.research.active}`)
  ) {
    const id = state.research.active
    state.research.progress[id] += researchCapacity(state, baseResearch)
  }
  if (scope === 'all') {
    state.influence = Math.min(
      BALANCE.influenceCap,
      state.influence +
        BALANCE.influencePerTurn +
        Math.floor(totalPopulation(state) / BALANCE.influencePopulation),
    )
  }
}
