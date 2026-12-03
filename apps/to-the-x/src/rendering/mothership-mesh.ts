import {Geometry3D} from '@pixi/3d'

const SIDES = 48
const TURN = Math.PI * 2
const DIMENSIONS = 3
// eslint-disable-next-line no-magic-numbers -- Fixed corner indices for a quad's two triangles.
const QUAD_TRIANGLES = [0, 1, 2, 0, 2, 3]

type ProfilePoint = readonly [axis: number, radius: number]

/** Revolves an axial profile around X. Each profile edge has its own normal at seams. */
export const revolveMothership = (profile: readonly ProfilePoint[]): Geometry3D => {
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  for (const [edge, [start, inner]] of profile.slice(0, -1).entries()) {
    const [end, outer] = profile[edge + 1]
    const length = Math.hypot(end - start, outer - inner)
    const normalAxis = (inner - outer) / length
    const normalRadius = (end - start) / length
    for (let side = 0; side < SIDES; side += 1) {
      const first = (side / SIDES) * TURN
      const next = ((side + 1) / SIDES) * TURN
      const index = positions.length / DIMENSIONS
      const corners = [
        [start, inner, first],
        [start, inner, next],
        [end, outer, next],
        [end, outer, first],
      ]
      for (const [axis, radius, angle] of corners) {
        const y = Math.cos(angle)
        const z = Math.sin(angle)
        positions.push(axis, radius * y, radius * z)
        normals.push(normalAxis, normalRadius * y, normalRadius * z)
      }
      indices.push(...QUAD_TRIANGLES.map((corner) => index + corner))
    }
  }
  return new Geometry3D({
    indices: new Uint16Array(indices),
    normals: new Float32Array(normals),
    positions: new Float32Array(positions),
  })
}
