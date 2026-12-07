import {SETTINGS} from '../settings/current'
import type {PlanetFormation, Star, StellarBody} from '../types'

/* eslint-disable no-magic-numbers -- Game-scale approximations for atmospheric retention and surface climate. */
const ACTIVITY_YEARS: Readonly<Record<StellarBody['spectral'], number>> = {
  A: 0.12,
  B: 0.12,
  F: 0.25,
  G: 0.35,
  K: 0.75,
  M: 1.8,
  O: 0.12,
}
const unit = (value: number) => Math.min(1, Math.max(0, value))
const activityFraction = ({age, spectral}: StellarBody): number =>
  ACTIVITY_YEARS[spectral] / (ACTIVITY_YEARS[spectral] + age)

interface HabitatInput {
  readonly body: PlanetFormation
  readonly stellarTemperature: number
  readonly star: Star
  readonly random: () => number
}

/** Rates the long-term surface environment on three independent game scales. */
export const habitatEnvironment = ({body, stellarTemperature, star, random}: HabitatInput) => {
  const irradiation = (stellarTemperature / 255) ** 4
  const activity = unit(activityFraction(star) * irradiation)
  const volatileSupply = unit(
    0.46 + 0.55 * random() + 0.2 * Math.min(1, body.orbit / star.snowLine),
  )
  const escapeSpeed = Math.sqrt(body.mass / body.radius)
  const atmosphere = unit(
    (escapeSpeed * (0.68 + 0.38 * random())) / Math.sqrt(Math.max(1, body.temperature / 255)) -
      0.3 * activity,
  )
  const temperateSurface = Math.exp(-(((body.temperature - 255) / 140) ** 2))
  return {
    atmosphere,
    stellarCalm: 1 - activity,
    surfaceWater: volatileSupply * temperateSurface * (0.75 + 0.25 * atmosphere),
  }
}

/** The weakest environmental requirement sets a ceiling on otherwise temperate worlds. */
export const habitatCeiling = (environment: ReturnType<typeof habitatEnvironment>) => {
  const {ceilingFloor, ceilingRange} = SETTINGS.generation.habitat
  return (
    ceilingFloor +
    ceilingRange *
      Math.min(environment.atmosphere, environment.surfaceWater, environment.stellarCalm)
  )
}
