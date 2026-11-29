import {expect, test} from 'vitest'
import {createDemoDocument} from '../../player/create-demo-document'
import type {PuppetDocument, PuppetSceneDeformerNode} from '../../player/document'
import {sampleVertices} from '../sample-vertices'

const translated = (): PuppetDocument => {
  const document = createDemoDocument()
  const part = document.parts[0]!
  const root: PuppetSceneDeformerNode = {
    boneRestPoints: [0, 0, 1, 0],
    bounds: {height: 1, width: 1, x: 0, y: 0},
    children: [{id: part.id, kind: 'part', locked: false, name: part.id, visible: true}],
    columns: 1,
    controlPoints: [10, 20, 11, 20],
    deformerType: 'rotation',
    id: 'translate',
    kind: 'deformer',
    locked: false,
    name: 'Translate',
    rows: 1,
    visible: true,
  }
  return {...document, scene: {roots: [root]}}
}

test('should compose parameter vertices before applying scene deformation without changing the document', () => {
  const document = translated()
  const frozen = structuredClone(document)
  const rest = sampleVertices({...document, parameterBindings: []}).get(document.parts[0]!.id)!
  const posed = sampleVertices(document, {'angle-x': 30}).get(document.parts[0]!.id)!
  expect(Array.from(rest.slice(0, 2))).toEqual([10, 20])
  expect(Array.from(posed.slice(8, 10))).toEqual([394, 260])
  expect(document).toEqual(frozen)
  posed[0] = 999
  expect(sampleVertices(document, {'angle-x': 30}).get(document.parts[0]!.id)![0]).toBe(10)
})

test('should return an empty owned map for a document without parts', () => {
  expect(sampleVertices({...createDemoDocument(), parts: [], scene: {roots: []}})).toEqual(
    new Map(),
  )
})

test('should interpolate scene deformer keyforms as well as part keyforms', () => {
  const base = translated()
  const document: PuppetDocument = {
    ...base,
    parameterBindings: [
      {
        id: 'move-parent',
        keyforms: [-30, 0, 30].map((value) => ({
          deformers: [
            {
              controlPoints: [10 + value, 20, 11 + value, 20],
              kind: 'deformer',
              nodeId: 'translate',
            },
          ],
          parts: [],
          values: [value],
        })),
        parameterIds: ['angle-x'],
        targetDeformerIds: ['translate'],
      },
    ],
  }
  expect(
    Array.from(sampleVertices(document, {'angle-x': 15}).get(document.parts[0]!.id)!.slice(0, 2)),
  ).toEqual([25, 20])
  expect(Array.from(sampleVertices(document).get(document.parts[0]!.id)!.slice(0, 2))).toEqual([
    10, 20,
  ])
})
