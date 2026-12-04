import {describe, expect, it} from 'vitest'
import {RoomChanges} from '../room-changes'

describe('RoomChanges', () => {
  it('should wake on a new event and promptly return when reconnecting with an older cursor', async () => {
    const changes = new RoomChanges()
    const {signal} = new AbortController()
    const waiting = changes.waitAfter(0, signal)
    changes.publish()
    await expect(waiting).resolves.toBe(1)
    await expect(changes.waitAfter(0, signal)).resolves.toBe(1)
  })

  it('should return the same cursor after the caller stops waiting', async () => {
    const changes = new RoomChanges()
    const controller = new AbortController()
    const waiting = changes.waitAfter(0, controller.signal)
    controller.abort()
    await expect(waiting).resolves.toBe(0)
  })
})
