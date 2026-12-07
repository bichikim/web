import {createNameGenerator} from './names'
/** Independent fleet names, reproducible by world seed and one-based construction sequence. */
export const generateMothershipName = (seed: number, sequence: number): string =>
  `모함 ${createNameGenerator(seed, 'motherships')(sequence - 1)}`
