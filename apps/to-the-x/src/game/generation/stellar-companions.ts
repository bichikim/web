/* eslint-disable no-magic-numbers -- Model coefficients and physical unit conversions are documented in formation.md. */
import type {StellarBody, StellarCompanion} from '../types'
import {stellarBody} from './stellar-body'
import {sampleNormal} from './sample-normal'
import {hierarchyLimit} from './hierarchy-limit'
import {stellarContactLimit} from './stellar-contact-limit'
const MODEL = {
  blackHoleMultiplicity: 0.07,
  daysPerYear: 365.25,
  hierarchyMargin: 1.2,
  hierarchySpread: 1.8,
  lowMass: 0.5,
  lowMultiplicity: 0.26,
  lowPeriodScatter: 1.3,
  lowSeparation: 5.3,
  maximumOrbit: 10000,
  periodMean: 5.03,
  periodScatter: 2.28,
  solarMultiplicity: 0.44,
  tripleFraction: 0.25,
}
export const stellarCompanions = (
  primary: StellarBody,
  system: string,
  names: (index: number) => string,
  random: () => number,
): readonly StellarCompanion[] => {
  const probability =
    primary.kind === 'black-hole'
      ? MODEL.blackHoleMultiplicity
      : primary.mass < MODEL.lowMass
        ? MODEL.lowMultiplicity
        : primary.mass < 1.5
          ? MODEL.solarMultiplicity
          : primary.mass < 5
            ? 0.5
            : primary.mass < 16
              ? 0.6
              : 0.8
  if (random() >= probability) {
    return []
  }
  const companions: StellarCompanion[] = []
  let forming = true
  while (forming) {
    const index = companions.length
    const age = Math.max(0.00001, primary.age)
    const turnoff = age < 1.25 ? (6.6 / age) ** (1 / 2.5) : (10 / age) ** (1 / 3)
    const gamma = primary.mass < MODEL.lowMass ? 0.4 : 0.3
    const ratio = (0.1 ** (1 + gamma) + random() * (1 - 0.1 ** (1 + gamma))) ** (1 / (1 + gamma))
    const mass = Math.max(0.08, Math.min(turnoff, primary.mass * ratio))
    const body = stellarBody(mass, primary.age)
    const normal = sampleNormal(random)
    const period =
      primary.mass < MODEL.lowMass
        ? Math.sqrt(MODEL.lowSeparation ** 3 / (primary.mass + mass)) *
          10 ** (MODEL.lowPeriodScatter * normal)
        : 10 ** (MODEL.periodMean + MODEL.periodScatter * normal) / MODEL.daysPerYear
    const inner = companions.at(-1)
    const eccentricity = period * MODEL.daysPerYear < 10 ? 0 : random() * 0.8
    const enclosed = primary.mass + companions.reduce((sum, companion) => sum + companion.mass, 0)
    const critical = hierarchyLimit(enclosed, mass, eccentricity)
    const orbit =
      inner === undefined
        ? Math.max(
            stellarContactLimit(primary, body, eccentricity),
            Math.min(MODEL.maximumOrbit, (period ** 2 * (primary.mass + mass)) ** (1 / 3)),
          )
        : inner.orbit * critical * (MODEL.hierarchyMargin + MODEL.hierarchySpread * random())
    if (orbit <= MODEL.maximumOrbit) {
      companions.push({
        ...body,
        eccentricity,
        id: `star:${system}:${index + 1}`,
        name: names(index),
        orbit,
      })
    }
    forming = orbit < MODEL.maximumOrbit && random() < MODEL.tripleFraction
  }
  return companions
}
