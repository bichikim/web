import {expect, test, vi} from 'vitest'
import {EventEmitter} from 'node:events'
import type {ServerResponse} from 'node:http'
import {createEmptyDocument} from '@winter-love/puppet/player'
import {createModelBackend} from '../../create-model-backend'
import {applyModelEvent, type ModelEvent} from '../../model-events'
import {modelEventSchema} from '../../protocol'
import {createHostClients} from '../create-host-clients'
import {createRenderBroker} from '../create-render-broker'

const responseFixture = () => {
  const events = new EventEmitter()
  const write = vi.fn<ServerResponse['write']>(() => false)
  return {
    events,
    response: Object.assign(events, {end: vi.fn(), write}) as unknown as ServerResponse,
    write,
  }
}

test.each([1, 32, 128])(
  'should bound writes for a blocked stream across %s commits and deliver the latest state on drain',
  (commits) => {
    const model = createModelBackend({document: createEmptyDocument(), sessionId: 'backpressure'})
    const clients = createHostClients(model, createRenderBroker())
    const slow = responseFixture()
    const fast = responseFixture()
    fast.write.mockReturnValue(true)
    clients.attach(null, fast.response)
    clients.attach(null, slow.response)
    const initial = JSON.parse(String(slow.write.mock.calls[0]![0])) as ModelEvent
    try {
      for (let index = 0; index < commits; index += 1) {
        model.request({
          document: {...model.read().document, framesPerSecond: 24 + (index % 5)},
          expectedRevision: index,
          ownerId: 'producer',
          requestId: `edit-${index}`,
          type: 'edit',
        })
      }
      expect(slow.write).toHaveBeenCalledTimes(1)
      expect(fast.write).toHaveBeenCalledTimes(commits + 1)
      slow.events.emit('drain')
      expect(slow.write).toHaveBeenCalledTimes(2)
      const latest = JSON.parse(String(slow.write.mock.calls[1]![0])) as ModelEvent
      expect(latest.sequence).toBe(commits)
      expect(applyModelEvent(applyModelEvent(undefined, initial), latest)).toEqual(model.read())
      slow.events.emit('drain')
      expect(slow.write).toHaveBeenCalledTimes(2)
    } finally {
      slow.events.emit('close')
      fast.events.emit('close')
      clients.close()
    }
  },
)

test('should remove drain work when a blocked stream closes', () => {
  const model = createModelBackend({document: createEmptyDocument(), sessionId: 'closed'})
  const clients = createHostClients(model, createRenderBroker())
  const slow = responseFixture()
  clients.attach(null, slow.response)
  model.request({
    document: {...model.read().document, framesPerSecond: 48},
    expectedRevision: 0,
    ownerId: 'producer',
    requestId: 'edit',
    type: 'edit',
  })
  slow.events.emit('close')
  slow.events.emit('drain')
  expect(slow.events.listenerCount('drain')).toBe(0)
  expect(slow.write).toHaveBeenCalledTimes(1)
  clients.close()
})

test.each([2, 16, 128])(
  'should retain compact artwork for %s parts after a blocked replacement and edit',
  (parts) => {
    const model = createModelBackend({document: createEmptyDocument(), sessionId: 'replacement'})
    const clients = createHostClients(model, createRenderBroker())
    const slow = responseFixture()
    clients.attach(null, slow.response)
    const source = 'data:image/png;base64,shared-replacement-artwork'
    const replacement = {
      ...createEmptyDocument(),
      parts: Array.from({length: parts}, (_, index) => ({
        id: `part-${index}`,
        mesh: {indices: [0, 1, 2], uvs: [0, 0, 1, 0, 0, 1], vertices: [0, 0, 1, 0, 0, 1]},
        texture: {height: 1, src: source, width: 1},
      })),
      scene: undefined,
    }
    try {
      expect(
        model.request({
          document: replacement,
          expectedRevision: 0,
          ownerId: 'test',
          requestId: 'replace',
          type: 'replace',
        }).ok,
      ).toBe(true)
      expect(
        model.request({
          document: {...model.read().document, framesPerSecond: 60},
          expectedRevision: 1,
          ownerId: 'test',
          requestId: 'edit',
          type: 'edit',
        }).ok,
      ).toBe(true)
      expect(slow.write).toHaveBeenCalledTimes(1)
      slow.events.emit('drain')
      const encoded = String(slow.write.mock.calls[1]![0])
      expect(encoded.split(source)).toHaveLength(2)
      const event = modelEventSchema.parse(JSON.parse(encoded))
      expect(event.document?.parts.map((part) => part.texture.src)).toEqual(
        Array.from({length: parts}, () => source),
      )
      expect(event.view.revision).toBe(2)
      expect(event.document?.framesPerSecond).toBe(60)
    } finally {
      slow.events.emit('close')
      clients.close()
    }
  },
)
