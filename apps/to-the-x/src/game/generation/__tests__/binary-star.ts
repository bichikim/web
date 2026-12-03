import type {Star} from '../../types'
export const binaryStar: Star = {
  age: 2,
  companions: [
    {
      age: 2,
      eccentricity: 0.3,
      id: 'star:binary:1',
      lifetime: 18,
      luminosity: 0.5,
      mass: 0.8,
      name: '동반성',
      orbit: 100,
      spectral: 'K',
      temperature: 5000,
    },
  ],
  diskMass: 12000,
  lifetime: 10,
  luminosity: 1,
  mass: 1,
  metallicity: 0,
  snowLine: 2.7,
  spectral: 'G',
  system: 'binary',
  temperature: 5772,
}
