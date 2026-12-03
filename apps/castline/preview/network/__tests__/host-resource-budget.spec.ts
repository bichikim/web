// @vitest-environment node
import {IncomingMessage, ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {describe, expect, it, vi} from 'vitest'
import {HostResourceBudget} from '../host-resource-budget'
import {RoomChanges} from '../room-changes'
import {RoomStreamLimits} from '../room-stream-limits'
import {RoomWaits} from '../room-waits'

function response(caller: string): ServerResponse {
  const socket = new Socket()
  Object.defineProperty(socket, 'remoteAddress', {value: caller})
  return new ServerResponse(new IncomingMessage(socket))
}

describe('HostResourceBudget', () => {
  it('should reset caller and host replay allowances at the next window', () => {
    const budget = new HostResourceBudget()
    const now = 5_000
    expect(Array.from({length: 4}, () => budget.admitReplayRead('one', now)).every(Boolean)).toBe(
      true,
    )
    expect(budget.admitReplayRead('one', now)).toBe(false)
    expect(
      Array.from({length: 20}, (_, index) => budget.admitReplayRead(`peer-${index}`, now)).every(
        Boolean,
      ),
    ).toBe(true)
    expect(budget.admitReplayRead('new-peer', now + 999)).toBe(false)
    expect(budget.admitReplayRead('one', now + 1_000)).toBe(true)
    expect(budget.admitReplayRead('new-peer', now + 1_000)).toBe(true)
  })

  it('should share the retained budget across downloads, player and spectator streams, and waits', async () => {
    const budget = new HostResourceBudget()
    const downloads = Array.from({length: 63}, (_, index) =>
      budget.reserve(`peer-${index}`, 'download'),
    )
    expect(downloads.every(Boolean)).toBe(true)
    const players = new RoomStreamLimits(budget)
    const spectators = new RoomStreamLimits(budget)
    const player = response('playing')
    const watcher = response('watching')
    expect(players.open(player, () => true)).toBe(true)
    expect(spectators.open(watcher, () => true)).toBe(true)

    const waits = new RoomWaits(budget)
    const changes = new RoomChanges()
    const listen = vi.spyOn(changes, 'waitAfter')
    const {signal} = new AbortController()
    const request = {caller: 'agent', cursor: 0, side: 'wizard', signal} as const
    await expect(waits.wait(changes, request)).rejects.toThrow(
      '동시에 기다리는 요청이 너무 많습니다',
    )
    expect(listen).not.toHaveBeenCalled()

    watcher.emit('close')
    const waiting = waits.wait(changes, request)
    expect(budget.reserve('new-peer', 'connection')).toBeNull()
    changes.publish()
    await waiting
    expect(budget.reserve('new-peer', 'connection')).toBeTypeOf('function')
  })

  it('should share caller capacity across resource types and ignore duplicate release', () => {
    const budget = new HostResourceBudget()
    const downloads = Array.from({length: 11}, () => budget.reserve('peer', 'download'))
    expect(downloads.every(Boolean)).toBe(true)
    const connection = budget.reserve('peer', 'connection')
    expect(connection).toBeTypeOf('function')
    expect(budget.reserve('peer', 'download')).toBeNull()
    expect(budget.reserve('other', 'download')).toBeTypeOf('function')
    connection?.()
    connection?.()
    expect(budget.reserve('peer', 'download')).toBeTypeOf('function')
    expect(budget.reserve('peer', 'connection')).toBeNull()
  })
})
