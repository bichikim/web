const MOON_DISTANCE = {denominator: 3, numerator: 4}
export const SYSTEM_DISPLAY = {
  fitBelts: true,
  fitSatellites: true,
  innerDistance: 224,
  orbitalSpacing: 10,
  satelliteSpacing: MOON_DISTANCE.numerator / MOON_DISTANCE.denominator,
} as const
