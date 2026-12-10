import {expect, test, vi} from 'vitest'
import {createEmptyDocument} from '../../../create-empty-document'
import {getPartRenderFrame} from '../../../internal/render-plan'
import {createGpuFrameStore} from '../create-frame-store'

test('should use the displayed hit areas until the new frame is shown', () => {
  const positions = [0, 0, 1, 0, 0, 1]
  const source = {
    ...createEmptyDocument(),
    hitAreas: [{id: 'first', name: 'First', partIds: ['part']}],
    parts: [
      {
        id: 'part',
        mesh: {indices: [0, 1, 2], uvs: positions, vertices: positions},
        texture: {height: 1, src: '', width: 1},
      },
    ],
    scene: {
      roots: [{id: 'part', kind: 'part' as const, locked: false, name: 'Part', visible: true}],
    },
  }
  const next = {...source, hitAreas: [{id: 'next', name: 'Next', partIds: ['part']}]}
  const store = createGpuFrameStore(source)
  const original = {frame: getPartRenderFrame(source), vertices: new Float32Array(positions)}
  const shifted = {
    frame: getPartRenderFrame(next),
    vertices: Float32Array.from(positions, (value) => value + 2),
  }

  store.show(original, source)
  original.vertices.fill(10)
  expect(store.updateDocument(next, true)).toBe(true)
  store.applyPreparedFrame(shifted)
  expect(store.hitTest({x: 0.2, y: 0.2})).toBe('first')
  expect(store.redrawable()?.vertices).toEqual(new Float32Array(positions))

  store.show(shifted, next)
  const displayed = shifted.vertices.slice()
  shifted.vertices.fill(10)
  expect(store.redrawable()?.vertices).toEqual(displayed)
  expect(store.hitTest({x: 0.2, y: 0.2})).toBeUndefined()
  expect(store.hitTest({x: 2.2, y: 2.2})).toBe('next')
})

test('should update the displayed mesh from a matching delta and copy after a skipped frame', () => {
  const positions = [0, 0, 1, 0, 0, 1]
  const document = {
    ...createEmptyDocument(),
    hitAreas: [{id: 'tap', name: 'Tap', partIds: ['part']}],
    parts: [
      {
        id: 'part',
        mesh: {indices: [0, 1, 2], uvs: positions, vertices: positions},
        texture: {height: 1, src: '', width: 1},
      },
    ],
    scene: {
      roots: [{id: 'part', kind: 'part' as const, locked: false, name: 'Part', visible: true}],
    },
  }
  const store = createGpuFrameStore(document)
  const frame = getPartRenderFrame(document)
  const first = Symbol()
  const second = Symbol()
  store.show(
    {
      frame,
      vertexPatch: {base: undefined, ranges: new Uint32Array(), revision: first},
      vertices: new Float32Array(positions),
    },
    document,
  )
  expect(store.hitTest({x: 1.25, y: 0.25})).toBeUndefined()

  const fullCopy = vi.spyOn(Float32Array.prototype, 'set')
  try {
    const words = new Uint32Array(new Float32Array([2]).buffer)
    store.show(
      {
        frame,
        vertexPatch: {base: first, ranges: new Uint32Array([2, 1, words[0]!]), revision: second},
        vertices: new Float32Array([0, 0, 2, 0, 0, 1]),
      },
      document,
    )
    expect(fullCopy).not.toHaveBeenCalled()
    expect(store.getPartVertices('part')).toEqual(new Float32Array([0, 0, 2, 0, 0, 1]))
    expect(store.hitTest({x: 1.25, y: 0.25})).toBe('tap')

    const latest = new Float32Array([3, 4, 5, 4, 3, 5])
    store.show(
      {
        frame,
        vertexPatch: {base: Symbol(), ranges: new Uint32Array(), revision: Symbol()},
        vertices: latest,
      },
      document,
    )
    expect(fullCopy).toHaveBeenCalledExactlyOnceWith(latest)
    expect(store.getPartVertices('part')).toEqual(latest)
    expect(store.hitTest({x: 3.25, y: 4.25})).toBe('tap')
  } finally {
    fullCopy.mockRestore()
  }
})
