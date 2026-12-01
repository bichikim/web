import {expect, test} from 'vitest'
import {createEmptyDocument, parseDocumentValue} from '@winter-love/puppet/player'
import {createModelBackend} from '../create-model-backend'
import {applyModelEvent, compactModelEvent, encodeModelEvent} from '../model-events'
import {modelEventSchema} from '../protocol'

const document = () => ({
  ...createEmptyDocument(),
  parts: ['first', 'second'].map((id) => ({
    id,
    mesh: {indices: [0, 1, 2], uvs: [0, 0, 1, 0, 0, 1], vertices: [0, 0, 1, 0, 0, 1]},
    texture: {height: 1, src: 'data:image/png;base64,shared-image-bytes', width: 1},
  })),
  scene: {
    roots: ['first', 'second'].map((id) => ({
      id,
      kind: 'part' as const,
      locked: false,
      name: id,
      partId: id,
      visible: true,
    })),
  },
})

test('should compact a full replacement and restore exact artwork through the wire schema', () => {
  const model = createModelBackend({document: createEmptyDocument(), sessionId: 'replacement'})
  const previous = model.read()
  model.request({
    document: document(),
    expectedRevision: 0,
    ownerId: 'test',
    requestId: 'open',
    type: 'replace',
  })
  const current = model.read()
  const event = encodeModelEvent(current, 1, previous)
  expect(event.document).toBe(current.document)
  expect(event.patch).toBeUndefined()
  const serialized = JSON.stringify(compactModelEvent(event))
  expect(serialized.split('shared-image-bytes')).toHaveLength(2)
  const received = applyModelEvent(previous, modelEventSchema.parse(JSON.parse(serialized)))
  const parsed = parseDocumentValue(current.document)
  expect(parsed.ok).toBe(true)
  if (!parsed.ok) {
    throw new Error('Expected valid fixture')
  }
  expect(received.document).toEqual(parsed.document)
  const {document: _document, ...metadata} = received
  expect(metadata).toEqual(JSON.parse(JSON.stringify(event.view)))
})

test('should retain small editing patches and unchanged document identity', () => {
  const model = createModelBackend({document: document(), sessionId: 'edit'})
  const previous = model.read()
  model.request({
    document: {...previous.document, framesPerSecond: 60},
    expectedRevision: 0,
    ownerId: 'test',
    requestId: 'edit',
    type: 'edit',
  })
  const event = encodeModelEvent(model.read(), 1, previous)
  expect(event.patch).toEqual([{op: 'add', path: '/framesPerSecond', value: 60}])
  const received = modelEventSchema.parse(JSON.parse(JSON.stringify(compactModelEvent(event))))
  expect(applyModelEvent(previous, received)).toEqual(model.read())
  expect(applyModelEvent(previous, {patch: [], sequence: 1, view: event.view}).document).toBe(
    previous.document,
  )
})
