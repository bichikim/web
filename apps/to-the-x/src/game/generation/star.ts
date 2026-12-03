/* eslint-disable no-magic-numbers -- Model coefficients and physical unit conversions are documented in formation.md. */
import type {Star, SystemId} from '../types'
import {stellarBody} from './stellar-body'
import {stellarCompanions} from './stellar-companions'
import {createNameGenerator} from './names'
import {sampleNormal} from './sample-normal'
import {stellarDiskMass} from './stellar-disk-mass'
import {sampleStellarPopulation} from './stellar-population'
const MODEL = {
  maximumAge: 13,
  metalMean: -0.08,
  metalScatter: 0.2,
  solarSnowLine: 2.7,
}
/** Present-day local population, conditional on supported main-sequence stars and stellar black holes. */
export const generateStar = (system: SystemId, random: () => number): Star => {
  const {mass, kind} = sampleStellarPopulation(random)
  const {lifetime} = stellarBody(mass, 0, kind)
  const minimumAge = Math.min(0.05, lifetime * 0.05)
  const age = minimumAge + random() * (Math.min(MODEL.maximumAge, lifetime * 0.95) - minimumAge)
  const body = stellarBody(mass, age, kind)
  const metallicity = Math.max(
    -1.5,
    Math.min(0.6, MODEL.metalMean + MODEL.metalScatter * sampleNormal(random)),
  )
  const diskMass = stellarDiskMass(body, random)
  const companionSeed = Math.floor(random() * 0x100000000)
  const companions = stellarCompanions(
    body,
    system,
    createNameGenerator(companionSeed, `companions:${system}`),
    random,
  )
  return {
    ...body,
    companions,
    diskMass,
    metallicity,
    snowLine: MODEL.solarSnowLine * Math.sqrt(body.luminosity),
    system,
  }
}
