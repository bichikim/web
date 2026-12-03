/* eslint-disable no-magic-numbers -- Dimensions describe the simplified orbital station. */
type Point = readonly [x: number, y: number, z: number]
type Profile = readonly (readonly [height: number, radius: number])[]
type StationMaterial = 'hull-drive' | 'hull-face' | 'hull-joint' | 'hull-stripe'

export interface StationFace {
  readonly material: StationMaterial
  readonly points: readonly Point[]
  readonly normal: Point
}

const SIDES = 16
const TURN = 2 * Math.PI
const DOCK_ORDER = [0, 3, 2, 5, 1, 4]
const TIER_SPACING = 5.5
const BASE_BOTTOM = -12
const BOX_SIDES = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [3, 7, 6, 2],
  [0, 4, 7, 3],
  [1, 2, 6, 5],
]

const face = (material: StationMaterial, points: readonly Point[]): StationFace => {
  const [first, second, third] = points
  const [ax, ay, az] = second.map((value, index) => value - first[index])
  const [bx, by, bz] = third.map((value, index) => value - first[index])
  const x = ay * bz - az * by
  const y = az * bx - ax * bz
  const z = ax * by - ay * bx
  const length = Math.hypot(x, y, z)
  return {material, normal: [x / length, y / length, z / length], points}
}

const radialPoint = (height: number, radius: number, angle: number): Point => [
  radius * Math.cos(angle),
  height,
  radius * Math.sin(angle),
]

const revolve = (profile: Profile, material: StationMaterial) =>
  profile.slice(0, -1).flatMap(([start, inner], edge) => {
    const [end, outer] = profile[edge + 1]
    return Array.from({length: SIDES}, (_, side) => {
      const first = (side * TURN) / SIDES
      const next = ((side + 1) * TURN) / SIDES
      return face(material, [
        radialPoint(start, inner, first),
        radialPoint(end, outer, first),
        radialPoint(end, outer, next),
        radialPoint(start, inner, next),
      ])
    })
  })

const ring = (y: number, inner: number, outer: number, material: StationMaterial) =>
  revolve(
    [
      [y - 0.45, inner],
      [y - 0.45, outer - 0.3],
      [y, outer],
      [y + 0.45, outer - 0.3],
      [y + 0.45, inner],
      [y - 0.45, inner],
    ],
    material,
  )

const box = (angle: number, center: Point, size: Point, material: StationMaterial) => {
  const [length, height, width] = size
  const [distance, elevation, offset] = center
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const corners: readonly Point[] = [
    [-1, -1, -1],
    [1, -1, -1],
    [1, 1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
    [1, -1, 1],
    [1, 1, 1],
    [-1, 1, 1],
  ]
  const points = corners.map(([x, y, z]): Point => {
    const along = distance + (x * length) / 2
    const across = offset + (z * width) / 2
    return [along * cos - across * sin, elevation + (y * height) / 2, along * sin + across * cos]
  })
  return BOX_SIDES.map((side) =>
    face(
      material,
      side.map((index) => points[index]),
    ),
  )
}

const dock = (index: number, elevation: number) => {
  const angle = (index * TURN) / DOCK_ORDER.length
  const end = index % 2 === 0 ? 22 : 19.5
  const root = 10
  const center = (end + root) / 2
  return [
    ...box(angle, [center, elevation - 0.8, 0], [end - root, 1.55, 1.9], 'hull-joint'),
    ...box(angle, [13.6, elevation - 0.15, 0], [5.6, 2.7, 3.4], 'hull-face'),
    ...box(angle, [end - 0.9, elevation - 0.8, 0], [1.8, 1.8, 2.7], 'hull-face'),
    ...box(angle, [16, elevation - 0.9, 2.2], [2.4, 0.42, 2.6], 'hull-drive'),
    ...box(angle, [16.7, elevation - 0.9, -2.2], [2.4, 0.42, 2.6], 'hull-drive'),
    ...box(angle, [13.9, elevation + 1.23, 0], [2.6, 0.12, 0.48], 'hull-stripe'),
  ]
}

const deck = (elevation: number) => [
  ...ring(elevation - 2.6, 8.6, 10.7, 'hull-joint'),
  ...ring(elevation + 1, 9.5, 11.8, 'hull-face'),
  ...DOCK_ORDER.flatMap((index) =>
    box(
      (index * TURN) / DOCK_ORDER.length,
      [6.1, elevation - 1.1, 0],
      [8.8, 3.8, 1.6],
      'hull-joint',
    ),
  ),
]

const CORE = [
  ...deck(0),
  ...revolve(
    [
      [BASE_BOTTOM, 0.04],
      [BASE_BOTTOM, 0.62],
      [-8, 1.9],
      [-4, 2.35],
      [-1.6, 3.9],
      [2, 4.8],
      [6.9, 2.15],
      [10.4, 1.7],
      [10.4, 0.04],
    ],
    'hull-face',
  ),
  ...revolve(
    [
      [9.7, 0.04],
      [9.7, 1.24],
      [16.3, 1.24],
      [17.6, 0.72],
      [24.8, 0.37],
      [26, 0.1],
      [26, 0.04],
    ],
    'hull-joint',
  ),
  ...ring(4.4, 2.3, 3.6, 'hull-drive'),
  ...ring(12.6, 1.15, 2.05, 'hull-face'),
  ...box(0, [0, 20.6, 0], [7, 0.38, 0.58], 'hull-face'),
] satisfies readonly StationFace[]

/** Both views keep the inner structure and add one exterior arm per completed facility. */
export const stationModel = (modules: number) => {
  const extraDecks = Math.max(0, Math.ceil(modules / DOCK_ORDER.length) - 1)
  const lowest = -extraDecks * TIER_SPACING - 3.15
  const extension =
    extraDecks === 0
      ? []
      : revolve(
          [
            [lowest, 0.04],
            [lowest, 2.6],
            [-1.6, 2.6],
            [-1.6, 0.04],
          ],
          'hull-joint',
        )
  const faces = [
    ...CORE,
    ...extension,
    ...Array.from({length: extraDecks}, (_, index) => deck(-(index + 1) * TIER_SPACING)).flat(),
    ...Array.from({length: modules}, (_, index) =>
      dock(
        DOCK_ORDER[index % DOCK_ORDER.length],
        -Math.floor(index / DOCK_ORDER.length) * TIER_SPACING,
      ),
    ).flat(),
  ]
  const focus = {x: 0, y: 4 + Math.min(0, lowest - BASE_BOTTOM) / 2, z: 0}
  return {faces, focus}
}

export const STATION_ANGLE = {pitch: 0.43, yaw: 0.38}
