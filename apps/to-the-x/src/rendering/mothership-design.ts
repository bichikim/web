/** Hull dimensions shared by the map model and its orthographic schematics. */
export const MOTHERSHIP_GEOMETRY = {
  bore: {x: 7, y: 11},
  drive: {x: 6, y: 9},
  driveDepth: 6,
  driveFace: -9,
  radius: {x: 9, y: 14},
  ringDepth: 8,
  ringSpacing: 15,
} as const

export type MothershipView = 'orbit' | 'side' | 'section'

/** Width of the cutaway overlay and radius where it meets the projected hull. */
export const MOTHERSHIP_SECTION_FRAME = {radius: 103, size: 224} as const
const SECTION_BORE_SCALE = 0.84

/** Inner radius common to the 3D hull and its module overlay. */
export const MOTHERSHIP_SECTION_BORE = MOTHERSHIP_GEOMETRY.bore.y * SECTION_BORE_SCALE

/** Mint nozzle light shared by the map and detail model. */
export const MOTHERSHIP_DRIVE_GLOW = [
  {color: '#bdffeaeb', offset: 0},
  {color: '#a1f8d9b5', offset: 0.21},
  {color: '#83ddbf70', offset: 0.47},
  {color: '#83ddbf2d', offset: 0.73},
  {color: '#83ddbf00', offset: 1},
] as const
