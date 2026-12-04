import {EventEmitter} from 'node:events'
import {expect, it, vi} from 'vitest'
import {createWorkspaceNotifications} from '../../create-workspace-notifications'
import {subscribeResponse} from '../subscribe-response'

const createResponse = () =>
  Object.assign(new EventEmitter(), {
    writableEnded: false,
    write: vi.fn<(chunk: string) => boolean>().mockReturnValue(true),
  })

it.each([3, 80])('should combine %i updates while the response waits for drain', (count) => {
  const notifications = createWorkspaceNotifications()
  const response = createResponse()
  response.write.mockReturnValueOnce(false)
  subscribeResponse(notifications, 'session', response, 0)
  expect(response.write).toHaveBeenCalledWith(expect.stringContaining('id: 0'))

  const paths = Array.from({length: count}, (_, index) => `file-${index}.txt`)
  paths.forEach((path, index) => {
    notifications.changed('session', {
      baseline: false,
      paths: [path],
      status: true,
      tree: index === 0,
    })
  })
  expect(response.write).toHaveBeenCalledTimes(1)

  response.emit('drain')
  expect(response.write).toHaveBeenCalledTimes(2)
  const [id, data] = response.write.mock.lastCall?.[0].split('\n') ?? []
  expect(id).toBe(`id: ${count}`)
  expect(data).toMatch(/^data: /u)
  expect(JSON.parse(data?.slice('data: '.length) ?? 'null')).toEqual({
    baseline: count === 80,
    paths: count === 3 ? paths : null,
    revision: count,
    status: true,
    tree: true,
  })
})

it('should preserve the latest numeric revision for a legacy subscriber', () => {
  const notifications = createWorkspaceNotifications()
  const response = createResponse()
  response.write.mockReturnValueOnce(false)
  subscribeResponse(notifications, 'session', response, null)

  notifications.changed('session')
  notifications.changed('session')
  expect(response.write).toHaveBeenCalledExactlyOnceWith('data: 0\n\n')
  response.emit('drain')
  expect(response.write).toHaveBeenLastCalledWith('data: 2\n\n')
  expect(response.write).toHaveBeenCalledTimes(2)
})

it('should release the drain and change listeners when the response closes', () => {
  const notifications = createWorkspaceNotifications()
  const stop = vi.fn()
  const response = createResponse()
  subscribeResponse({...notifications, subscribe: () => stop}, 'session', response, null)

  response.emit('close')
  expect(response.listenerCount('drain')).toBe(0)
  expect(stop).toHaveBeenCalledExactlyOnceWith()
})
