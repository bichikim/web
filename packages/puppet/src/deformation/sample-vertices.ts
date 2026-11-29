import type {PuppetDocument} from '../player/document'
import {composeParameterVertices, type PuppetParameterValueMap} from './composition'
import {composeParameterScene} from './scene'
import {applySceneNodeDeformers} from './vertices'

/** Samples owned world-space vertex buffers, without physics, glue or renderer effects. */
export const sampleVertices = (
  document: PuppetDocument,
  parameterValues: PuppetParameterValueMap = {},
): ReadonlyMap<string, Float32Array> => {
  const vertices = new Map(
    document.parts.map((part) => [
      part.id,
      new Float32Array(
        composeParameterVertices({
          document,
          parameterValues,
          partId: part.id,
          restVertices: part.mesh.vertices,
        }),
      ),
    ]),
  )
  applySceneNodeDeformers(composeParameterScene(document, parameterValues).roots, vertices)
  return vertices
}
