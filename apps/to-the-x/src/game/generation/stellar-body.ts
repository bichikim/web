/* eslint-disable no-magic-numbers -- Model coefficients and physical unit conversions are documented in formation.md. */
import type {StellarBody} from '../types'
const MODEL = {
  horizonPerSun: 2.953,
  maximumLifetime: 1e6,
}
/** Current mass and evolutionary state are separate: a living O star is not automatically a remnant. */
export const stellarBody = (
  mass: number,
  age: number,
  kind: NonNullable<StellarBody['kind']> = 'main-sequence',
): StellarBody => {
  if (kind === 'black-hole') {
    return {
      age,
      horizon: mass * MODEL.horizonPerSun,
      kind: 'black-hole',
      lifetime: MODEL.maximumLifetime,
      luminosity: 0,
      mass,
      spectral: 'M',
      temperature: 0,
    }
  }
  const luminosity = mass < 0.43 ? 0.23 * mass ** 2.3 : mass <= 2 ? mass ** 4 : 1.5 * mass ** 3.5
  const temperature = Math.round(5772 * (luminosity / (mass ** 0.8) ** 2) ** 0.25)
  return {
    age,
    kind: 'main-sequence',
    lifetime: (10 * mass) / luminosity,
    luminosity,
    mass,
    spectral:
      temperature < 3900
        ? 'M'
        : temperature < 5300
          ? 'K'
          : temperature < 6000
            ? 'G'
            : temperature < 7300
              ? 'F'
              : temperature < 10000
                ? 'A'
                : temperature < 30000
                  ? 'B'
                  : 'O',
    temperature,
  }
}
