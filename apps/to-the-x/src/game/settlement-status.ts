import {SETTINGS} from './settings/current'
import {BALANCE} from './balance'
import {colonyOutput} from './facilities'
import {longTermEnvironment} from './base-lifetime'
import {supplyHorizon} from './supply-horizon'
import type {Planet} from './types'
export const SETTLEMENT_RULES = SETTINGS.settlement
export type SettlementStatus = 'unsettled' | 'outpost' | 'colony'
export const settlementStatus = (planet: Planet, turn: number): SettlementStatus => {
  if (!planet.colony) {
    return 'unsettled'
  }
  const output = colonyOutput(planet)
  return planet.surveyed &&
    output.habitat >= SETTLEMENT_RULES.colonyHabitat &&
    planet.population >= output.minimum &&
    longTermEnvironment(planet, turn) &&
    supplyHorizon(planet) >= BALANCE.survivalRequiredTurns
    ? 'colony'
    : 'outpost'
}
