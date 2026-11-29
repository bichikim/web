import {expect, test} from 'vitest'
import {
  createDemoDocument,
  type PuppetDocument,
  type PuppetParameterValueMap,
} from '@winter-love/puppet/player'
import {sampleVertices} from '@winter-love/puppet/sampler'
import {samplingDocument} from '../sampling-document.mjs'

// An isolated branch must not change selected vertices or the caller's original scene.
test('should keep the same sampled vertices while dropping unrelated scene branches', () => {
  const base = createDemoDocument()
  const document: PuppetDocument = {
    ...base,
    scene: {
      roots: [
        {
          boneRestPoints: [0, 0, 1, 0],
          bounds: {height: 1, width: 1, x: 0, y: 0},
          children: base.scene!.roots,
          columns: 1,
          controlPoints: [10, 20, 11, 20],
          deformerType: 'rotation',
          id: 'parent',
          kind: 'deformer',
          locked: false,
          name: 'Parent',
          rows: 1,
          visible: true,
        },
      ],
    },
  }
  const before = structuredClone(document)
  const partId = document.parts[1]!.id
  const selected = samplingDocument(document, [partId])
  expect(selected.parts).toHaveLength(1)
  expect(selected.scene.roots).toHaveLength(1)
  expect(selected.scene.roots[0].children).toHaveLength(1)
  const poses: ReadonlyArray<PuppetParameterValueMap> = [{'angle-x': 30}, {'angle-y': -30}]
  for (const values of poses) {
    expect(sampleVertices(selected, values).get(partId)).toEqual(
      sampleVertices(document, values).get(partId),
    )
  }
  expect(document).toEqual(before)
})

test('should retain cross-branch skinning frames', () => {
  const document = createDemoDocument()
  const scene = {
    roots: [
      ...document.scene!.roots,
      {
        id: 'skin',
        kind: 'part' as const,
        locked: false,
        name: 'Skin',
        skinning: {bind: {x: 0, xx: 1, xy: 0, y: 0, yx: 0, yy: 1}, influences: []},
        visible: true,
      },
    ],
  }
  expect(samplingDocument({...document, scene}, [document.parts[0]!.id]).scene).toBe(scene)
})

test('should sample an implicit scene and an empty part selection', () => {
  const document = createDemoDocument()
  const implicit = samplingDocument({...document, scene: undefined}, [document.parts[0]!.id])
  expect(implicit.scene).toBeUndefined()
  expect(sampleVertices(implicit).get(document.parts[0]!.id)).toEqual(
    new Float32Array(document.parts[0]!.mesh.vertices),
  )
  expect(sampleVertices(samplingDocument(document, []))).toEqual(new Map())
})
