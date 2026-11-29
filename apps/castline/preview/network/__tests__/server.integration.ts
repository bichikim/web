import {once} from 'node:events'
import {createServer} from 'node:http'
import {expect, it, onTestFinished, vi} from 'vitest'
import {type RoomLinks, type RoomTicket} from '../protocol'
import {createRoomHandler} from '../server'

async function startServer(): Promise<string> {
  const handle = createRoomHandler(new URL('../../tactics/server-thread.ts', import.meta.url))
  const server = createServer((request, response) => {
    void handle(request, response)
  })
  const listening = once(server, 'listening')
  server.listen(0, '127.0.0.1')
  onTestFinished(async () => {
    const closed = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await closed
  })
  await listening
  const address = server.address()
  if (address === null || typeof address === 'string') {
    throw new Error('Castline did not bind a TCP port.')
  }

  return `http://127.0.0.1:${address.port}`
}

it('ends the live spectator stream when an idle room expires', async () => {
  const origin = await startServer()
  const signal = AbortSignal.timeout(3_000)
  const created = await fetch(`${origin}/api/rooms`, {method: 'POST', signal})
  expect(created.status).toBe(201)
  const host: RoomTicket = await created.json()
  const linksResponse = await fetch(`${origin}/api/rooms/${host.code}/links`, {
    headers: {authorization: `Bearer ${host.token}`},
    signal,
  })
  expect(linksResponse.status).toBe(200)
  const links: RoomLinks = await linksResponse.json()
  const watchKey = new URL(links.watchPath, origin).searchParams.get('watch')
  const path = `${origin}/api/watch/${watchKey}`
  const events = await fetch(`${path}/events`, {signal})
  expect(events.status).toBe(200)
  expect(events.headers.get('content-type')).toContain('text/event-stream')
  const stream = events.body
  if (stream === null) {
    throw new Error('Castline did not open the spectator stream.')
  }
  const reader = stream.getReader()
  expect((await reader.read()).done).toBe(false)
  reader.releaseLock()

  const lifetime = 12 * 60 * 60 * 1000
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + lifetime + 1)
  try {
    const next = await fetch(`${origin}/api/rooms`, {method: 'POST', signal})
    expect(next.status).toBe(201)
    await next.body?.cancel()
  } finally {
    clock.mockRestore()
  }
  const expired = await fetch(path, {signal})
  expect(expired.status).toBe(404)
  await expired.body?.cancel()
  await stream.pipeTo(new WritableStream()).catch((cause: unknown) => {
    if (!signal.aborted) {
      throw cause
    }
    throw new Error('The expired room still has an open spectator response.', {cause})
  })
})

it('admits room creation again after the waiting-room limit expires', async () => {
  const origin = await startServer()
  const signal = AbortSignal.timeout(3_000)
  const create = () => fetch(`${origin}/api/rooms`, {method: 'POST', signal})
  const allocated = await Promise.all(Array.from({length: 8}, create))
  await Promise.all(allocated.map((room) => room.body?.cancel()))
  expect(allocated.map((room) => room.status)).toEqual(Array.from({length: 8}, () => 201))
  const limited = await create()
  expect(limited.status).toBe(429)
  await limited.body?.cancel()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5 * 60 * 1000 + 1)
  try {
    const next = await create()
    expect(next.status).toBe(201)
    await next.body?.cancel()
  } finally {
    clock.mockRestore()
  }
})

it('returns a tactic diagnostic from the worker and accepts a corrected order', async () => {
  const origin = await startServer()
  const signal = AbortSignal.timeout(4_000)
  const created = await fetch(`${origin}/api/rooms`, {method: 'POST', signal})
  expect(created.status).toBe(201)
  const host: RoomTicket = await created.json()
  const path = `${origin}/api/rooms/${host.code}`
  const joined = await fetch(`${path}/join`, {method: 'POST', signal})
  expect(joined.status).toBe(201)
  await joined.body?.cancel()
  const submit = (source: string) =>
    fetch(`${path}/submit`, {
      body: JSON.stringify({revision: 0, source}),
      headers: {authorization: `Bearer ${host.token}`, 'content-type': 'application/json'},
      method: 'POST',
      signal,
    })
  const invalid = await submit('(')
  expect(invalid.status).toBe(422)
  expect(await invalid.json()).toMatchObject({issue: {line: 1}})
  const accepted = await submit("magic.bolt('fire')")
  expect(accepted.status).toBe(200)
  expect(await accepted.json()).toEqual({ok: true})
})
