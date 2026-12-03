import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {expect, it, onTestFinished, vi} from 'vitest'
import {HostResourceBudget} from '../host-resource-budget'
import {type RoomLinks, type RoomTicket} from '../protocol'
import {ReplayArchive} from '../replay'
import {RoomChanges} from '../room-changes'
import {createRoomHandler} from '../server'
import {CallerFailures} from '../caller-failures'

function roomClock() {
  let now = 0
  return {
    read: () => now,
    set: (milliseconds: number) => {
      now = milliseconds
    },
  }
}

async function startServer(
  resources?: HostResourceBudget,
  readTime?: () => number,
): Promise<string> {
  const handle = createRoomHandler(
    new URL('../../tactics/server-thread.ts', import.meta.url),
    resources,
    {readTime},
  )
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

function postRoom(url: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers)
  headers.set('content-type', 'application/json')
  return fetch(url, {body: '{}', ...options, headers, method: 'POST'})
}

function openRoom(origin: string, signal?: AbortSignal): Promise<Response> {
  return postRoom(`${origin}/api/rooms`, signal ? {signal} : {})
}

async function enterOpponent(origin: string, host: RoomTicket, signal?: AbortSignal) {
  const room = `${origin}/api/rooms/${host.code}`
  const response = await fetch(`${room}/links`, {
    headers: {authorization: `Bearer ${host.token}`},
    ...(signal ? {signal} : {}),
  })
  const links: RoomLinks = await response.json()
  const invitation = new URL(links.invitationPath ?? '', origin)
  const key = new URLSearchParams(invitation.hash.slice(1)).get('player')
  return postRoom(`${room}/claim`, {
    body: JSON.stringify({key}),
    ...(signal ? {signal} : {}),
  })
}

it('should budget replay downloads and reuse only the authorized side’s payload', async () => {
  const resources = new HostResourceBudget()
  const origin = await startServer(resources)
  const created = await openRoom(origin)
  const host: RoomTicket = await created.json()
  const entered = await enterOpponent(origin, host)
  expect(entered.status).toBe(200)
  const guest: RoomTicket = await entered.json()
  const room = `${origin}/api/rooms/${host.code}`
  const volley = "cast('fire-bolt','enemy')\n".repeat(4)
  const orders = [volley, '', '', volley, '', '', volley, '']
  for (const [revision, source] of orders.entries()) {
    // eslint-disable-next-line no-await-in-loop -- Both orders must settle before the following phase.
    await Promise.all(
      [host, guest].map(async (seat) => {
        const result = await postRoom(`${room}/submit`, {
          body: JSON.stringify({revision, source: seat.side === 'wizard' ? source : ''}),
          headers: {authorization: `Bearer ${seat.token}`},
        })
        expect(result.status).toBe(200)
        await result.body?.cancel()
      }),
    )
  }

  const read = (seat: RoomTicket, query = '') =>
    fetch(`${room}/replay${query}`, {headers: {authorization: `Bearer ${seat.token}`}})
  const materialize = vi.spyOn(ReplayArchive.prototype, 'read')
  onTestFinished(() => materialize.mockRestore())
  const reservations = Array.from({length: 12}, () => resources.reserve('127.0.0.1', 'download'))
  expect(reservations.every(Boolean)).toBe(true)
  const limited = await read(host)
  await limited.body?.cancel()
  for (const release of reservations) {
    release?.()
  }
  expect(limited.status).toBe(429)
  expect(materialize).not.toHaveBeenCalled()

  const hostReplay = await read(host)
  expect(hostReplay.status).toBe(200)
  const payload = await hostReplay.text()
  expect(JSON.parse(payload)).toMatchObject({
    frames: expect.arrayContaining([expect.objectContaining({source: volley})]),
    match: {phaseCount: orders.length, winner: 'wizard'},
  })
  const sameReplay = await read(host, '?id=1')
  expect(sameReplay.status).toBe(200)
  expect(await sameReplay.text()).toBe(payload)
  expect(materialize).toHaveBeenCalledExactlyOnceWith('wizard', {id: 1})

  const guestReplay = await read(guest)
  expect(guestReplay.status).toBe(200)
  expect(JSON.stringify(await guestReplay.json())).not.toContain("cast('fire-bolt','enemy')")
  expect(materialize).toHaveBeenLastCalledWith('opponent', {id: 1})

  const agent = new Client({name: 'castline-integration', version: '1.0.0'})
  await agent.connect(new StreamableHTTPClientTransport(new URL('/mcp', origin)))
  onTestFinished(() => agent.close())
  const page = await agent.callTool({
    arguments: {limit: 1, roomCode: host.code, seatToken: host.token},
    name: 'get_replay',
  })
  expect(page.isError).toBeFalsy()
  expect(page.structuredContent).toMatchObject({match: {id: 1}, nextOffset: 1})
})

it('should require a JSON request to open a room', async () => {
  const origin = await startServer()
  const invalid = await fetch(`${origin}/api/rooms`, {
    headers: {origin},
    method: 'POST',
  })
  expect(invalid.status).toBe(415)
  await invalid.body?.cancel()

  const unrelated = await fetch(`${origin}/api/rooms`, {
    body: '{}',
    headers: {'content-type': 'application/json', origin: 'https://other.example'},
    method: 'POST',
  })
  expect(unrelated.status).toBe(403)
  await unrelated.body?.cancel()

  const opened = await fetch(`${origin}/api/rooms`, {
    body: '{}',
    headers: {'content-type': 'application/json; charset=utf-8', origin},
    method: 'POST',
  })
  expect(opened.status).toBe(201)
  await opened.body?.cancel()
})

it('should require an invitation and share failed admission limits across transports', async () => {
  const clock = roomClock()
  const origin = await startServer(undefined, clock.read)
  const created = await openRoom(origin)
  const host: RoomTicket = await created.json()
  const room = `${origin}/api/rooms/${host.code}`
  const agent = new Client({name: 'castline-integration', version: '1.0.0'})
  await agent.connect(new StreamableHTTPClientTransport(new URL('/mcp', origin)))
  onTestFinished(() => agent.close())

  const noKey = await postRoom(`${room}/join`)
  expect(noKey.status).toBe(403)
  const diagnostic = await noKey.json()
  const agentWithoutKey = await agent.callTool({
    arguments: {roomCode: host.code},
    name: 'join_room',
  })
  expect(agentWithoutKey.isError).toBe(true)
  expect(agentWithoutKey.content).toContainEqual(
    expect.objectContaining({text: expect.stringContaining(diagnostic.message)}),
  )
  const missingCode = host.code === 'ZZZZZZ' ? 'YYYYYY' : 'ZZZZZZ'
  const denied = await postRoom(`${origin}/api/rooms/${missingCode}/claim`, {
    body: JSON.stringify({key: 'invalid'}),
  })
  expect(denied.status).toBe(403)
  expect(await denied.json()).toEqual(diagnostic)
  for (const attempt of await Promise.all(
    Array.from({length: 3}, () => postRoom(`${room}/join`)),
  )) {
    expect(attempt.status).toBe(403)
    // eslint-disable-next-line no-await-in-loop -- Close each response body after its assertion.
    await attempt.body?.cancel()
  }

  const blocked = await enterOpponent(origin, host)
  expect(blocked.status).toBe(429)
  await blocked.body?.cancel()
  const agentBlocked = await agent.callTool({arguments: {roomCode: host.code}, name: 'join_room'})
  expect(agentBlocked.content).toContainEqual(
    expect.objectContaining({text: expect.stringContaining('입장 요청이 너무 많습니다')}),
  )
  clock.set(10_000)
  const joined = await enterOpponent(origin, host)
  expect(joined.status).toBe(200)
  expect(await joined.json()).toMatchObject({code: host.code, side: 'opponent'})
})

it('should expire handoff keys according to each room host’s clock', async () => {
  const clock = roomClock()
  const otherClock = roomClock()
  const origins = await Promise.all([
    startServer(undefined, clock.read),
    startServer(undefined, otherClock.read),
  ])
  const pending = await Promise.all(
    origins.map(async (origin) => {
      const created = await openRoom(origin)
      expect(created.status).toBe(201)
      const host: RoomTicket = await created.json()
      const room = `${origin}/api/rooms/${host.code}`
      const issued = await postRoom(`${room}/handoff`, {
        headers: {authorization: `Bearer ${host.token}`},
      })
      expect(issued.status).toBe(201)
      const {key} = (await issued.json()) as {key: string}
      return () => postRoom(`${room}/resume`, {body: JSON.stringify({key})})
    }),
  )

  clock.set(10 * 60 * 1000)
  otherClock.set(10 * 60 * 1000 - 1)
  const [expired, valid] = await Promise.all(pending.map((resume) => resume()))
  expect([expired.status, valid.status]).toEqual([410, 200])
  await Promise.all([expired.body?.cancel(), valid.body?.cancel()])
})

it('continues serving ordinary requests while retained resource slots are full', async () => {
  const budget = new HostResourceBudget()
  const existing = Array.from({length: 64}, (_, index) =>
    budget.reserve(`peer-${index}`, 'download'),
  )
  expect(existing.every(Boolean)).toBe(true)
  const origin = await startServer(budget)
  const signal = AbortSignal.timeout(3_000)
  const guide = await fetch(`${origin}/agent.md`, {signal})
  expect(guide.status).toBe(200)
  await guide.body?.cancel()

  const created = await openRoom(origin, signal)
  expect(created.status).toBe(201)
  const host: RoomTicket = await created.json()
  const url = `${origin}/api/rooms/${host.code}/events`
  const options = {headers: {authorization: `Bearer ${host.token}`}, signal}
  const limited = await fetch(url, options)
  expect(limited.status).toBe(429)
  expect(limited.headers.get('content-type')).toContain('application/json')
  await limited.body?.cancel()
  existing[0]?.()
  const events = await fetch(url, options)
  expect(events.status).toBe(200)
  expect(events.headers.get('content-type')).toContain('text/event-stream')
  await events.body?.cancel()
})

it('should reject cross-origin player and spectator stream requests before reserving a slot', async () => {
  const resources = new HostResourceBudget()
  const reserve = vi.spyOn(resources, 'reserve')
  const origin = await startServer(resources)
  const host: RoomTicket = await (await openRoom(origin)).json()
  const room = `${origin}/api/rooms/${host.code}`
  const authorization = `Bearer ${host.token}`
  const linksResponse = await fetch(`${room}/links`, {headers: {authorization}})
  const links: RoomLinks = await linksResponse.json()
  const watchKey = new URL(links.watchPath, origin).searchParams.get('watch')
  const paths = [`${room}/events`, `${origin}/api/watch/${watchKey}/events`]

  const blocked = await Promise.all(
    paths.map(async (url) => {
      const response = await fetch(url, {headers: {authorization, 'sec-fetch-site': 'cross-site'}})
      await response.body?.cancel()
      return response.status
    }),
  )
  expect(blocked).toEqual([403, 403])
  expect(reserve).not.toHaveBeenCalled()

  await Promise.all(
    paths.map(async (url) => {
      const response = await fetch(url, {
        headers: {authorization, origin, 'sec-fetch-site': 'same-origin'},
      })
      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toContain('text/event-stream')
      expect(response.headers.get('content-security-policy')).toBe("frame-ancestors 'self'")
      expect(response.headers.get('x-frame-options')).toBe('SAMEORIGIN')
      await response.body?.cancel()
    }),
  )
})

it('ends the live spectator stream when an idle room expires', async () => {
  const clock = roomClock()
  const origin = await startServer(undefined, clock.read)
  const signal = AbortSignal.timeout(3_000)
  const created = await openRoom(origin, signal)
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

  const lifetime = 5 * 60 * 1000
  clock.set(lifetime + 1)
  const next = await openRoom(origin, signal)
  expect(next.status).toBe(201)
  await next.body?.cancel()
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
  const clock = roomClock()
  const origin = await startServer(undefined, clock.read)
  const signal = AbortSignal.timeout(3_000)
  const create = () => openRoom(origin, signal)
  const allocated = await Promise.all(Array.from({length: 8}, create))
  await Promise.all(allocated.map((room) => room.body?.cancel()))
  expect(allocated.map((room) => room.status)).toEqual(Array.from({length: 8}, () => 201))
  const limited = await create()
  expect(limited.status).toBe(429)
  await limited.body?.cancel()
  clock.set(5 * 60 * 1000 + 1)
  const next = await create()
  expect(next.status).toBe(201)
  await next.body?.cancel()
})

it('should admit submissions only with permitted JSON requests and header credentials', async () => {
  const origin = await startServer()
  const created = await openRoom(origin)
  const seat: RoomTicket = await created.json()
  const joined = await enterOpponent(origin, seat)
  expect(joined.status).toBe(200)
  await joined.body?.cancel()

  const request = `${origin}/api/rooms/${seat.code}/submit`
  const authorization = `Bearer ${seat.token}`
  const order = JSON.stringify({revision: 0, source: ''})
  const denied = await fetch(request, {
    body: order,
    headers: {authorization, 'content-type': 'text/plain', origin},
    method: 'POST',
  })
  expect(denied.status).toBe(415)
  await denied.body?.cancel()

  const unrelated = await postRoom(request, {
    body: order,
    headers: {authorization, origin: 'https://other.example'},
  })
  expect(unrelated.status).toBe(403)
  await unrelated.body?.cancel()

  const legacy = new URL(request)
  legacy.searchParams.set('session', seat.token)
  const queryOnly = await postRoom(legacy.href, {body: order})
  expect(queryOnly.status).toBe(403)
  await queryOnly.body?.cancel()

  const accepted = await fetch(request, {
    body: order,
    headers: {authorization, 'content-type': 'application/json', origin},
    method: 'POST',
  })
  expect(accepted.status).toBe(200)
  await accepted.body?.cancel()
})

it('returns a tactic diagnostic from the worker and accepts a corrected order', async () => {
  const origin = await startServer()
  const signal = AbortSignal.timeout(4_000)
  const created = await openRoom(origin, signal)
  expect(created.status).toBe(201)
  const host: RoomTicket = await created.json()
  const path = `${origin}/api/rooms/${host.code}`
  const joined = await enterOpponent(origin, host, signal)
  expect(joined.status).toBe(200)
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

it('shares tactic failure admission between HTTP and MCP and still accepts passing', async () => {
  const origin = await startServer()
  const created = await openRoom(origin)
  expect(created.status).toBe(201)
  const host: RoomTicket = await created.json()
  const path = `${origin}/api/rooms/${host.code}`
  const joined = await enterOpponent(origin, host)
  expect(joined.status).toBe(200)
  await joined.body?.cancel()
  const agent = new Client({name: 'castline-integration', version: '1.0.0'})
  await agent.connect(new StreamableHTTPClientTransport(new URL('/mcp', origin)))
  onTestFinished(() => agent.close())

  const check = CallerFailures.prototype.blocked
  const admission = vi
    .spyOn(CallerFailures.prototype, 'blocked')
    .mockImplementationOnce(function seedFailures(this: CallerFailures, caller, now) {
      for (const age of [5, 4, 3, 2, 1, 0]) {
        this.record(caller, now - age)
      }
      return check.call(this, caller, now)
    })
  onTestFinished(() => {
    admission.mockRestore()
  })

  const submit = (source: string) =>
    fetch(`${path}/submit`, {
      body: JSON.stringify({revision: 0, source}),
      headers: {authorization: `Bearer ${host.token}`, 'content-type': 'application/json'},
      method: 'POST',
    })
  const source = "magic.bolt('fire')"
  const browser = await submit(source)
  expect(browser.status).toBe(429)
  const diagnostic = await browser.json()
  const mcp = await agent.callTool({
    arguments: {revision: 0, roomCode: host.code, seatToken: host.token, source},
    name: 'submit_order',
  })
  expect(mcp).toMatchObject({
    isError: true,
    structuredContent: {error: diagnostic, ok: false},
  })
  const skipped = await submit('')
  expect(skipped.status).toBe(200)
  expect(await skipped.json()).toEqual({ok: true})
})

it('rejects MCP event streams while allowing stateless tool calls', async () => {
  const origin = await startServer()
  const endpoint = new URL('/mcp', origin)
  const stream = await fetch(endpoint, {
    headers: {accept: 'text/event-stream'},
    signal: AbortSignal.timeout(3_000),
  })
  expect(stream.status).toBe(405)
  expect(stream.headers.get('allow')).toBe('POST')
  expect(await stream.text()).toBe('')

  const agent = new Client({name: 'castline-integration', version: '1.0.0'})
  await agent.connect(new StreamableHTTPClientTransport(endpoint))
  onTestFinished(() => agent.close())
  const {tools} = await agent.listTools()
  expect(tools.map(({name}) => name)).toContain('wait_for_turn')
  expect((await agent.callTool({name: 'get_rules'})).isError).toBeFalsy()
})

it('shares the controller transfer window across browser, agent, and single-use links', async () => {
  const clock = roomClock()
  const origin = await startServer(undefined, clock.read)
  const created = await openRoom(origin)
  expect(created.status).toBe(201)
  const host: RoomTicket = await created.json()
  const url = `${origin}/api/rooms/${host.code}`
  const linksResponse = await fetch(`${url}/links`, {
    headers: {authorization: `Bearer ${host.token}`},
  })
  const links: RoomLinks = await linksResponse.json()
  const path = new URL(links.playerPath, origin)
  const playerKey = new URLSearchParams(path.hash.slice(1)).get('player')
  const claimed = await postRoom(`${url}/claim`, {
    body: JSON.stringify({key: playerKey}),
  })
  expect(claimed.status).toBe(200)
  const viewer: RoomTicket = await claimed.json()
  const agent = new Client({name: 'castline-integration', version: '1.0.0'})
  await agent.connect(new StreamableHTTPClientTransport(new URL('/mcp', origin)))
  onTestFinished(() => agent.close())

  const post = (action: string, seat: RoomTicket) =>
    postRoom(`${url}/${action}`, {
      headers: {authorization: `Bearer ${seat.token}`},
    })
  const call = (name: string, seat: RoomTicket) =>
    agent.callTool({arguments: {roomCode: seat.code, seatToken: seat.token}, name})

  const first = await post('control', viewer)
  expect(first.status).toBe(200)
  await first.body?.cancel()
  const second = await call('take_control', host)
  expect(second.isError).toBeFalsy()
  expect(second.structuredContent).toMatchObject({canControl: true})
  const data = second.structuredContent
  const cursor =
    typeof data === 'object' && data !== null && 'cursor' in data ? data.cursor : undefined
  expect(cursor).toEqual(expect.any(Number))

  const current = await post('control', host)
  expect(current.status).toBe(200)
  await current.body?.cancel()
  const limited = await post('control', viewer)
  expect(limited.status).toBe(429)
  await limited.body?.cancel()
  const denied = await call('take_control', viewer)
  expect(denied.isError).toBe(true)
  expect(denied.content).toEqual(
    expect.arrayContaining([
      expect.objectContaining({text: expect.stringContaining('조작권을 너무 자주')}),
    ]),
  )
  expect((await call('get_state', host)).structuredContent).toMatchObject({
    canControl: true,
    cursor,
  })

  const link = await post('handoff', host)
  expect(link.status).toBe(201)
  const {key} = (await link.json()) as {key: string}
  const resume = () => postRoom(`${url}/resume`, {body: JSON.stringify({key})})
  const delayed = await resume()
  expect(delayed.status).toBe(429)
  await delayed.body?.cancel()
  clock.set(5_000)
  const recovered = await resume()
  expect(recovered.status).toBe(200)
  const newController: RoomTicket = await recovered.json()
  expect((await call('get_state', newController)).structuredContent).toMatchObject({
    canControl: true,
  })
  const consumed = await resume()
  expect(consumed.status).toBe(410)
  await consumed.body?.cancel()
})

it('should coalesce an agent disconnect followed by the same seat returning in a browser', async () => {
  const origin = await startServer()
  const created = await openRoom(origin)
  const host: RoomTicket = await created.json()
  const agent = new Client({name: 'castline-integration', version: '1.0.0'})
  await agent.connect(new StreamableHTTPClientTransport(new URL('/mcp', origin)))
  onTestFinished(() => agent.close())

  const window = new AbortController()
  const clock = AbortSignal.timeout
  const timer = vi
    .spyOn(AbortSignal, 'timeout')
    .mockImplementation((ms) => (ms === 1_000 ? window.signal : clock(ms)))
  const publish = vi.spyOn(RoomChanges.prototype, 'publish')
  onTestFinished(() => {
    timer.mockRestore()
    publish.mockRestore()
  })
  const request = {roomCode: host.code, seatToken: host.token}

  const online = await agent.callTool({arguments: request, name: 'get_state'})
  expect(online.structuredContent).toMatchObject({connected: {wizard: true}, cursor: 1})
  expect(publish).toHaveBeenCalledOnce()
  const left = await agent.callTool({arguments: request, name: 'leave_room'})
  expect(left.isError).toBeFalsy()
  expect(publish).toHaveBeenCalledOnce()

  const events = await fetch(`${origin}/api/rooms/${host.code}/events`, {
    headers: {authorization: `Bearer ${host.token}`},
    signal: AbortSignal.timeout(3_000),
  })
  expect(events.status).toBe(200)
  const stream = events.body
  if (stream === null) {
    throw new Error('Expected the browser session to receive an SSE snapshot.')
  }
  const reader = stream.getReader()
  try {
    const first = await reader.read()
    expect(new TextDecoder().decode(first.value)).toContain('"wizard":true')
    window.abort()
    expect(publish).toHaveBeenCalledOnce()
  } finally {
    await reader.cancel()
  }
})

it('returns an MCP tool error for an extra wait on the same seat and admits a later wait', async () => {
  const origin = await startServer()
  const created = await openRoom(origin)
  expect(created.status).toBe(201)
  const host: RoomTicket = await created.json()
  const agent = new Client({name: 'castline-integration', version: '1.0.0'})
  await agent.connect(new StreamableHTTPClientTransport(new URL('/mcp', origin)))
  onTestFinished(() => agent.close())

  const access = {roomCode: host.code, seatToken: host.token}
  const state = await agent.callTool({arguments: access, name: 'get_state'})
  const data = state.structuredContent
  if (
    typeof data !== 'object' ||
    data === null ||
    !('cursor' in data) ||
    typeof data.cursor !== 'number'
  ) {
    throw new Error('MCP state did not include a cursor.')
  }
  const {cursor} = data
  const registered = Promise.withResolvers<RoomChanges>()
  const waitAfter = RoomChanges.prototype.waitAfter
  const listener = vi
    .spyOn(RoomChanges.prototype, 'waitAfter')
    .mockImplementationOnce(function observeWait(this: RoomChanges, version, signal) {
      const waiting = waitAfter.call(this, version, signal)
      registered.resolve(this)
      return waiting
    })
  onTestFinished(() => {
    listener.mockRestore()
  })

  const wait = (afterCursor: number, waitMs: number) =>
    agent.callTool({
      arguments: {...access, afterCursor, waitMs},
      name: 'wait_for_turn',
    })
  const first = wait(cursor, 3_000)
  const changes = await Promise.race([
    registered.promise,
    first.then(() => {
      throw new Error('The first wait completed without registering.')
    }),
  ])

  const extra = await wait(cursor, 100)
  expect(extra.isError).toBe(true)
  expect(extra.content).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        text: expect.stringContaining('동시에 기다리는 요청이 너무 많습니다'),
      }),
    ]),
  )
  changes.publish()
  const completed = await first
  expect(completed.isError).toBeFalsy()
  expect(completed.structuredContent).toMatchObject({cursor: cursor + 1})

  const next = await wait(cursor + 1, 1)
  expect(next.isError).toBeFalsy()
  expect(next.structuredContent).toMatchObject({cursor: cursor + 1})
})

it('keeps a waiting room for an active MCP controller and expires it after inactivity', async () => {
  const clock = roomClock()
  const origin = await startServer(undefined, clock.read)
  const created = await openRoom(origin)
  expect(created.status).toBe(201)
  const host: RoomTicket = await created.json()
  const agent = new Client({name: 'castline-integration', version: '1.0.0'})
  await agent.connect(new StreamableHTTPClientTransport(new URL('/mcp', origin)))
  onTestFinished(() => agent.close())
  const state = () =>
    agent.callTool({
      arguments: {roomCode: host.code, seatToken: host.token},
      name: 'get_state',
    })
  const roomLifetime = 5 * 60 * 1000
  const agentLifetime = 90_000
  clock.set(roomLifetime + 1)
  const create = () => openRoom(origin)
  const seat = () =>
    fetch(`${origin}/api/rooms/${host.code}/seat`, {
      headers: {authorization: `Bearer ${host.token}`},
    })
  expect((await state()).isError).toBeFalsy()
  await (await create()).body?.cancel()
  const active = await seat()
  expect(active.status).toBe(200)
  await active.body?.cancel()

  clock.set(roomLifetime + agentLifetime + 2)
  await (await create()).body?.cancel()
  const recovery = await seat()
  expect(recovery.status).toBe(200)
  await recovery.body?.cancel()

  clock.set(2 * roomLifetime + 2)
  await (await create()).body?.cancel()
  const inactive = await seat()
  expect(inactive.status).toBe(404)
  await inactive.body?.cancel()
})

it('should share recovery admission across HTTP and MCP without broadcasting viewer changes', async () => {
  const publish = vi.spyOn(RoomChanges.prototype, 'publish')
  onTestFinished(() => publish.mockRestore())
  const clock = roomClock()
  const origin = await startServer(undefined, clock.read)
  const signal = AbortSignal.timeout(4_000)
  const created = await openRoom(origin, signal)
  expect(created.status).toBe(201)
  const host: RoomTicket = await created.json()
  const room = `${origin}/api/rooms/${host.code}`
  const links = await fetch(`${room}/links`, {
    headers: {authorization: `Bearer ${host.token}`},
    signal,
  })
  const own: RoomLinks = await links.json()
  const key = new URLSearchParams(new URL(own.playerPath, origin).hash.slice(1)).get('player')
  const claim = () =>
    postRoom(`${room}/claim`, {
      body: JSON.stringify({key}),
      signal,
    })
  const invite = new URLSearchParams(new URL(own.invitationPath ?? '', origin).hash.slice(1)).get(
    'player',
  )
  const joined = await postRoom(`${room}/claim`, {
    body: JSON.stringify({key: invite}),
    signal,
  })
  expect(joined.status).toBe(200)
  await joined.body?.cancel()
  expect(publish).toHaveBeenCalledTimes(1)
  const first = await claim()
  expect(first.status).toBe(200)
  const viewer: RoomTicket = await first.json()
  const events = await fetch(`${room}/events`, {
    headers: {authorization: `Bearer ${viewer.token}`},
    signal,
  })
  expect(events.status).toBe(200)
  const stream = events.body
  if (stream === null) {
    throw new Error('Expected a connected viewer')
  }
  const reader = stream.getReader()
  expect((await reader.read()).done).toBe(false)
  reader.releaseLock()

  const agent = new Client({name: 'castline-integration', version: '1.0.0'})
  await agent.connect(new StreamableHTTPClientTransport(new URL('/mcp', origin)))
  onTestFinished(() => agent.close())
  const recoverWithAgent = () =>
    agent.callTool({arguments: {playerKey: key, roomCode: host.code}, name: 'join_room'})
  const restored = await recoverWithAgent()
  expect(restored.isError).toBeFalsy()
  expect(restored.structuredContent).toMatchObject({state: {canControl: false, cursor: 1}})

  const more = await Promise.all(Array.from({length: 6}, claim))
  expect(more.every((response) => response.status === 200)).toBe(true)
  await Promise.all(more.map((response) => response.body?.cancel()))
  expect(await stream.getReader().read()).toEqual({done: true, value: undefined})
  const limited = await claim()
  expect(limited.status).toBe(429)
  await limited.body?.cancel()
  const denied = await recoverWithAgent()
  expect(denied.isError).toBe(true)
  expect(denied.content).toEqual(
    expect.arrayContaining([
      expect.objectContaining({text: expect.stringContaining('복구 요청이 너무 많습니다')}),
    ]),
  )
  expect(publish).toHaveBeenCalledTimes(1)
  const check = (ticket: RoomTicket) =>
    fetch(`${room}/seat`, {headers: {authorization: `Bearer ${ticket.token}`}, signal})
  const [evicted, controlling] = await Promise.all([check(viewer), check(host)])
  expect(evicted.status).toBe(403)
  expect(controlling.status).toBe(200)
  await Promise.all([evicted.body?.cancel(), controlling.body?.cancel()])
  clock.set(10_000)
  const retry = await claim()
  expect(retry.status).toBe(200)
  await retry.body?.cancel()
  expect(publish).toHaveBeenCalledTimes(1)
})

it('rejects another stream for the same seat token before sending SSE headers', async () => {
  const origin = await startServer()
  const signal = AbortSignal.timeout(4_000)
  const created = await openRoom(origin, signal)
  expect(created.status).toBe(201)
  const host: RoomTicket = await created.json()
  const connect = () =>
    fetch(`${origin}/api/rooms/${host.code}/events`, {
      headers: {authorization: `Bearer ${host.token}`},
      signal,
    })
  const active = await Promise.all([connect(), connect()])
  expect(active.map((response) => response.status)).toEqual([200, 200])

  const refused = await connect()
  expect(refused.status).toBe(429)
  expect(refused.headers.get('content-type')).toContain('application/json')
  await refused.body?.cancel()
  await Promise.all(active.map((response) => response.body?.cancel()))
})

it('counts retained joined rooms against the caller limit and admits a room after expiry', async () => {
  const clock = roomClock()
  const origin = await startServer(undefined, clock.read)
  const signal = AbortSignal.timeout(4_000)
  const create = () => openRoom(origin, signal)
  for (let group = 0; group < 6; group += 1) {
    clock.set(group * 20_000)
    // eslint-disable-next-line no-await-in-loop -- Guests join each batch before the next batch starts.
    await Promise.all(
      Array.from({length: 4}, async () => {
        const created = await create()
        expect(created.status).toBe(201)
        const host: RoomTicket = await created.json()
        const joined = await enterOpponent(origin, host, signal)
        expect(joined.status).toBe(200)
        await joined.body?.cancel()
      }),
    )
  }
  const limited = await create()
  expect(limited.status).toBe(429)
  await limited.body?.cancel()

  clock.set(5 * 60 * 1000 + 1)
  const admitted = await create()
  expect(admitted.status).toBe(201)
  await admitted.body?.cancel()
})
