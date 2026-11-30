import {describe, expect, it, vi} from 'vitest'
import {RoomChanges} from '../room-changes'
import {RoomWaits} from '../room-waits'

describe('RoomWaits', () => {
  it('should allow both seats to wait and free each slot on abort or publication', async () => {
    const waits = new RoomWaits()
    const changes = new RoomChanges()
    const listen = vi.spyOn(changes, 'waitAfter')
    const wizard = new AbortController()
    const opponent = new AbortController()
    const first = waits.wait(changes, 'wizard', 0, wizard.signal)
    const second = waits.wait(changes, 'opponent', 0, opponent.signal)

    await expect(waits.wait(changes, 'wizard', 0, opponent.signal)).rejects.toThrow(
      '동시에 기다리는 요청이 너무 많습니다',
    )
    await expect(waits.wait(changes, 'wizard', 1, opponent.signal)).resolves.toBeUndefined()
    expect(listen).toHaveBeenCalledTimes(2)

    wizard.abort()
    await first
    const replacement = waits.wait(changes, 'wizard', 0, opponent.signal)
    changes.publish()
    await Promise.all([second, replacement])

    const next = waits.wait(changes, 'opponent', 1, opponent.signal)
    changes.publish()
    await next
    expect(listen).toHaveBeenCalledTimes(4)
  })

  it('should refuse a new listener at the global limit and admit it once a slot opens', async () => {
    const waits = new RoomWaits()
    const rooms = Array.from({length: 64}, () => new RoomChanges())
    const pending = rooms.map((room) => waits.wait(room, 'wizard', 0, new AbortController().signal))
    const extra = new RoomChanges()
    const listen = vi.spyOn(extra, 'waitAfter')
    const {signal} = new AbortController()

    await expect(waits.wait(extra, 'wizard', 0, signal)).rejects.toThrow(
      '동시에 기다리는 요청이 너무 많습니다',
    )
    expect(listen).not.toHaveBeenCalled()
    rooms[0].publish()
    await pending[0]
    const admitted = waits.wait(extra, 'wizard', 0, signal)
    extra.publish()
    await admitted
    expect(listen).toHaveBeenCalledOnce()

    for (const room of rooms.slice(1)) {
      room.publish()
    }
    await Promise.all(pending)
  })
})
