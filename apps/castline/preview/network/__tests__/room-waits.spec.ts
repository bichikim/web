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
    const first = waits.wait(changes, {
      caller: 'first',
      cursor: 0,
      side: 'wizard',
      signal: wizard.signal,
    })
    const second = waits.wait(changes, {
      caller: 'first',
      cursor: 0,
      side: 'opponent',
      signal: opponent.signal,
    })

    await expect(
      waits.wait(changes, {caller: 'first', cursor: 0, side: 'wizard', signal: opponent.signal}),
    ).rejects.toThrow('동시에 기다리는 요청이 너무 많습니다')
    await expect(
      waits.wait(changes, {caller: 'first', cursor: 1, side: 'wizard', signal: opponent.signal}),
    ).resolves.toBeUndefined()
    expect(listen).toHaveBeenCalledTimes(2)

    wizard.abort()
    await first
    const replacement = waits.wait(changes, {
      caller: 'first',
      cursor: 0,
      side: 'wizard',
      signal: opponent.signal,
    })
    changes.publish()
    await Promise.all([second, replacement])

    const next = waits.wait(changes, {
      caller: 'first',
      cursor: 1,
      side: 'opponent',
      signal: opponent.signal,
    })
    changes.publish()
    await next
    expect(listen).toHaveBeenCalledTimes(4)
  })

  it('should share caller slots across rooms and free them when a wait aborts', async () => {
    const waits = new RoomWaits()
    const rooms = Array.from({length: 8}, () => new RoomChanges())
    const controller = new AbortController()
    const {signal} = new AbortController()
    const request = {caller: 'first', cursor: 0, side: 'wizard', signal: controller.signal} as const
    const pending = rooms.map((room) => waits.wait(room, request))
    const extra = new RoomChanges()
    const listen = vi.spyOn(extra, 'waitAfter')

    await expect(waits.wait(extra, request)).rejects.toThrow('동시에 기다리는 요청이 너무 많습니다')
    expect(listen).not.toHaveBeenCalled()

    const independent = waits.wait(extra, {...request, caller: 'second', signal})
    extra.publish()
    await independent
    controller.abort()
    await Promise.all(pending)

    const restored = waits.wait(extra, {...request, cursor: 1, signal})
    extra.publish()
    await restored
    expect(listen).toHaveBeenCalledTimes(2)
  })

  it('should refuse a new listener at the global limit and admit it once a slot opens', async () => {
    const waits = new RoomWaits()
    const rooms = Array.from({length: 64}, () => new RoomChanges())
    const pending = rooms.map((room, index) =>
      waits.wait(room, {
        caller: `peer-${Math.floor(index / 8)}`,
        cursor: 0,
        side: 'wizard',
        signal: new AbortController().signal,
      }),
    )
    const extra = new RoomChanges()
    const listen = vi.spyOn(extra, 'waitAfter')
    const {signal} = new AbortController()

    await expect(
      waits.wait(extra, {caller: 'extra', cursor: 0, side: 'wizard', signal}),
    ).rejects.toThrow('동시에 기다리는 요청이 너무 많습니다')
    expect(listen).not.toHaveBeenCalled()
    rooms[0].publish()
    await pending[0]
    const admitted = waits.wait(extra, {caller: 'extra', cursor: 0, side: 'wizard', signal})
    extra.publish()
    await admitted
    expect(listen).toHaveBeenCalledOnce()

    for (const room of rooms.slice(1)) {
      room.publish()
    }
    await Promise.all(pending)
  })
})
