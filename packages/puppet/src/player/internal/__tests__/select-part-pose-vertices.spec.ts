import {expect, test} from 'vitest'
import {applyGlue} from '../../../deformation/glue'
import type {PuppetGlue} from '../../document'
import {selectPartPoseVertices} from '../select-part-pose-vertices'

test('should preserve touched vertices through chained rigid and edge Glue', () => {
  const coordinates = new Map([
    ['hair', [0, 0, 0.5, 0.25, 1, 1, 2, 2, 3, -1, 5, 6]],
    ['ribbon', [2, -2, 5, 6, 7, 12, 3, 6]],
    ['pin', [-1, -1, -5, 12, 12, 20]],
  ])
  const connections: readonly PuppetGlue[] = [
    {
      first: {partId: 'hair', vertexIndex: 4},
      id: 'hair-ribbon',
      mode: 'rigid',
      rotation: {first: 3, second: 2},
      second: {partId: 'ribbon', vertexIndex: 1},
      strength: 0.7,
      weight: 0.5,
    },
    {
      first: {partId: 'ribbon', vertexIndex: 3},
      id: 'ribbon-pin',
      mode: 'translate',
      second: {edge: {endIndex: 2, position: 0.3}, partId: 'pin', vertexIndex: 0},
      strength: 0.9,
      weight: 1,
    },
  ]
  const selected = selectPartPoseVertices(connections, 'hair', [5, 2, 0])
  const take = (source: Map<string, number[]>) =>
    new Map(
      [...selected.indices].map(([id, indices]) => {
        const values = source.get(id)!
        return [id, indices.flatMap((index) => values.slice(index * 2, index * 2 + 2))]
      }),
    )
  const sampled = take(coordinates)
  applyGlue(connections, coordinates)
  applyGlue(selected.glue, sampled)
  expect(selected.indices.get('hair')).toHaveLength(5)
  expect(sampled).toEqual(take(coordinates))
})
