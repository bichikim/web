import {getAttributeData, IcosahedronGeometry, Vector3} from '@pixi/3d'

export interface GlobeDirection {
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface ColonyCell {
  readonly id: number
  readonly center: GlobeDirection
  readonly corners: readonly GlobeDirection[]
  readonly neighbors: readonly number[]
}

const DIMENSIONS = 3
const grids = new Map<number, readonly ColonyCell[]>()

/** The dual of an icosphere has six-sided cells and twelve five-sided vertices. */
export const colonyGrid = (detail: number): readonly ColonyCell[] => {
  const cached = grids.get(detail)
  if (cached !== undefined) {
    return cached
  }
  const sphere = new IcosahedronGeometry({detail})
  const positions = getAttributeData(sphere, 'aPosition', DIMENSIONS)
  const nodes = Array.from({length: positions.length / DIMENSIONS}, (_, id) => ({
    corners: [] as Vector3[],
    neighbors: new Set<number>(),
    point: new Vector3().fromArray(positions, id * DIMENSIONS),
  }))
  const triangles = sphere.indices
  for (let offset = 0; offset < triangles.length; offset += DIMENSIONS) {
    const first = triangles[offset]
    const second = triangles[offset + 1]
    const third = triangles[offset + 2]
    const corner = new Vector3()
      .copyFrom(nodes[first].point)
      .add(nodes[second].point)
      .add(nodes[third].point)
      .normalize()
    nodes[first].corners.push(corner)
    nodes[second].corners.push(corner)
    nodes[third].corners.push(corner)
    nodes[first].neighbors.add(second).add(third)
    nodes[second].neighbors.add(first).add(third)
    nodes[third].neighbors.add(first).add(second)
  }
  const cells = nodes.map(({point, corners, neighbors}, id) => {
    const axis = Math.abs(point.y) > Math.abs(point.x) ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)
    const east = axis.cross(point).normalize()
    const north = new Vector3().copyFrom(point).cross(east)
    const angle = (corner: Vector3) => Math.atan2(corner.dot(north), corner.dot(east))
    return {
      center: point,
      corners: corners.sort((first, second) => angle(first) - angle(second)),
      id,
      neighbors: [...neighbors],
    }
  })
  sphere.destroy()
  grids.set(detail, cells)
  return cells
}
