import type {Role, View} from './types'
export const settings = {
  armAngle: 15,
  bodyX: 10,
  bodyY: 5,
  column: 600,
  columns: 3,
  heading: 44,
  headX: 30,
  headY: 15,
  labelY: 28,
  milliseconds: 1000,
  padding: 20,
  period: 6,
  resolution: 0.16,
  step: 1000,
  stride: 3,
}
export const crops = {
  face: {
    source: {height: 2400, width: 2400, x: 1200, y: -200},
    target: {height: 2100, width: 1800, x: -250, y: -350},
  },
  full: {
    source: {height: 7000, width: 5800, x: -500, y: -400},
    target: {height: 8000, width: 6500, x: -2300, y: -700},
  },
  sleeve: {
    source: {height: 2600, width: 3000, x: 900, y: 1000},
    target: {height: 2900, width: 3500, x: -1050, y: 1000},
  },
}
export const guideIds: Record<View, Record<Role, string[]>> = {
  face: {source: ['ArtMesh390'], target: ['psd-53']},
  full: {
    source: ['ArtMesh390', 'ArtMesh254', 'ArtMesh267'],
    target: ['psd-53', 'psd-30', 'psd-35'],
  },
  sleeve: {
    source: ['ArtMesh254', 'ArtMesh697', 'ArtMesh267', 'ArtMesh268'],
    target: ['psd-30', 'psd-35'],
  },
}
