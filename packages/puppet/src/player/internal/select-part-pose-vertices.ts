import type {PuppetGlue} from '../document'

/** Includes the grabbed triangle and every point read by its connected Glue operations. */
export const selectPartPoseVertices = (
  connections: readonly PuppetGlue[],
  partId: string,
  vertices: readonly [number, number, number],
) => {
  const offsets = new Map<string, Map<number, number>>()
  const include = (id: string, index: number) => {
    let indices = offsets.get(id)
    if (indices === undefined) {
      indices = new Map()
      offsets.set(id, indices)
    }
    const offset = indices.get(index) ?? indices.size
    indices.set(index, offset)
    return offset
  }
  const triangle = [
    include(partId, vertices[0]),
    include(partId, vertices[1]),
    include(partId, vertices[2]),
  ] as const
  const glue = connections.map(({first, second, rotation, ...connection}): PuppetGlue => {
    const firstIndex = include(first.partId, first.vertexIndex)
    const secondIndex = include(second.partId, second.vertexIndex)
    const edge =
      'edge' in second
        ? {...second.edge, endIndex: include(second.partId, second.edge.endIndex)}
        : undefined
    const directionFirst =
      rotation === undefined ? undefined : include(first.partId, rotation.first)
    const directionSecond =
      rotation === undefined ? undefined : include(second.partId, rotation.second)
    return {
      ...connection,
      first: {...first, vertexIndex: firstIndex},
      second: {...second, vertexIndex: secondIndex, ...(edge === undefined ? {} : {edge})},
      ...(directionFirst === undefined || directionSecond === undefined
        ? {}
        : {rotation: {first: directionFirst, second: directionSecond}}),
    }
  })
  const indices = new Map(
    [...offsets].map(([id, positions]) => [id, [...positions.keys()]] as const),
  )
  return {glue, indices, triangle}
}
