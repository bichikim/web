import {IncomingMessage, ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {openRoomStream} from '../room-sse'

describe('openRoomStream', () => {
  afterEach(() => vi.restoreAllMocks())

  it('should resume with only the latest snapshot after the response drains', async () => {
    const response = new ServerResponse(new IncomingMessage(new Socket()))
    const resumed = Promise.withResolvers<void>()
    const write = vi
      .spyOn(response, 'write')
      .mockReturnValueOnce(false)
      .mockImplementation(() => {
        resumed.resolve()
        return true
      })
    const stream = openRoomStream(response)

    stream.send('initial')
    stream.send('outdated')
    stream.send('latest')
    expect(write.mock.calls).toEqual([['initial']])

    response.emit('drain')
    await resumed.promise
    expect(write.mock.calls).toEqual([['initial'], ['latest']])
  })

  it('should destroy a response whose drain deadline expires', async () => {
    const deadline = new AbortController()
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal)
    const response = new ServerResponse(new IncomingMessage(new Socket()))
    vi.spyOn(response, 'write').mockReturnValue(false)
    const destroyed = Promise.withResolvers<void>()
    vi.spyOn(response, 'destroy').mockImplementation(() => {
      destroyed.resolve()
      return response
    })
    const stream = openRoomStream(response)

    stream.send('initial')
    deadline.abort()
    await destroyed.promise
    expect(response.destroy).toHaveBeenCalledOnce()
  })
})
