import type {Star} from '../types'
import {createDisk, type ProtoplanetaryDisk} from './protoplanetary-disk'
import {createRandom} from './random'
import {stellarDiskMass} from './stellar-disk-mass'
const SOLAR_SNOW_LINE = 2.7
export interface PlanetaryHost {
  /** Explicit stellar ID for separate circumstellar systems; omitted for the legacy/shared frame. */
  readonly id?: string
  /** Formation namespace and physical parameters of this host. */
  readonly star: Star
  /** Host-specific density, material budget and stable radial region. */
  readonly disk: ProtoplanetaryDisk
}
/** A wide binary receives two independent disks, each truncated by the other star. */
export const planetaryHosts = (seed: number, star: Star): readonly PlanetaryHost[] => {
  const disk = createDisk(seed, star)
  const [companion] = star.companions ?? []
  if (star.companions?.length !== 1 || companion === undefined || disk.mass !== star.mass) {
    return [{disk, star}]
  }
  const secondary: Star = {
    ...companion,
    companions: [
      {
        ...star,
        eccentricity: companion.eccentricity,
        id: `star:${star.system}`,
        name: '',
        orbit: companion.orbit,
      },
    ],
    diskMass: stellarDiskMass(companion, createRandom(seed, `disk-mass:${companion.id}`)),
    metallicity: star.metallicity,
    snowLine: SOLAR_SNOW_LINE * Math.sqrt(companion.luminosity),
    system: `${star.system}-secondary`,
  }
  return [
    {disk, id: `star:${star.system}`, star},
    {disk: createDisk(seed, secondary, 'circumstellar'), id: companion.id, star: secondary},
  ]
}
