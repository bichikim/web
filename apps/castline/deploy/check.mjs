import assert from 'node:assert/strict'

const SMOKE_DEADLINE_MS = 45_000
const HTTP_OK = 200
const HTTP_CREATED = 201
const HTTP_FORBIDDEN = 403
const GUIDE_HEADER_LINES = 4
const MCP_WAIT_MS = 5_000

const transportSite = new URL(process.argv[2]).origin
const site = process.argv[3] ?? transportSite
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
const deadline = AbortSignal.timeout(SMOKE_DEADLINE_MS)
const streams = new AbortController()
const signal = AbortSignal.any([deadline, streams.signal])

function request(path, {body, headers, token} = {}) {
  return fetch(new URL(path, transportSite), {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      ...(bypass ? {'x-vercel-protection-bypass': bypass} : {}),
      ...(token ? {authorization: `Bearer ${token}`} : {}),
      ...(body === undefined ? {} : {'content-type': 'application/json', origin: site}),
      ...headers,
    },
    method: body === undefined ? 'GET' : 'POST',
    redirect: 'error',
    signal,
  })
}

async function check(path, options, status = HTTP_OK) {
  const response = await request(path, options)
  assert.equal(response.status, status, `${options?.body ? 'POST' : 'GET'} ${path.split('?')[0]}`)
  return response
}

async function mcp(method, params) {
  const response = await check('/mcp', {
    body: {id: 1, jsonrpc: '2.0', method, params},
    headers: {accept: 'application/json, text/event-stream'},
  })
  const {error, result} = await response.json()
  assert.equal(error, undefined, `MCP ${method}`)
  assert.equal(result?.isError, undefined, `MCP ${method} returned a tool error`)
  return result
}

async function* snapshots(path) {
  const response = await check(path, {
    headers: {accept: 'text/event-stream', 'sec-fetch-site': 'same-origin'},
  })
  assert.match(response.headers.get('content-type') ?? '', /^text\/event-stream/u)
  let pending = ''
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const frames = (pending + chunk).split('\n\n')
    pending = frames.pop()
    for (const frame of frames) {
      if (frame.startsWith('data: ')) {
        yield JSON.parse(frame.slice('data: '.length))
      }
    }
  }
}

async function until(stream, predicate) {
  // eslint-disable-next-line no-await-in-loop -- Read SSE messages until the expected state arrives.
  for (let entry = await stream.next(); !entry.done; entry = await stream.next()) {
    if (predicate(entry.value)) {
      return entry.value
    }
  }
  throw new Error('The stream closed before the expected room update.')
}

try {
  await check('/')
  await check('/effects.html')
  await check(
    '/api/rooms',
    {body: {}, headers: {origin: 'https://invalid.example'}},
    HTTP_FORBIDDEN,
  )
  const wizard = await (await check('/api/rooms', {body: {}}, HTTP_CREATED)).json()
  const room = `/api/rooms/${wizard.code}`
  const guide = await (await check(`${room}/agent.md`)).text()
  assert.ok(
    guide.includes(`${site}/?room=${wizard.code}`),
    guide.split('\n').slice(0, GUIDE_HEADER_LINES).join(' '),
  )
  const links = await (await check(`${room}/links`, {token: wizard.token})).json()
  const playerKey = new URLSearchParams(new URL(links.invitationPath, site).hash.slice(1)).get(
    'player',
  )
  const opponent = await (await check(`${room}/claim`, {body: {key: playerKey}})).json()
  const watchKey = new URL(links.watchPath, site).searchParams.get('watch')
  const views = [
    snapshots(`${room}/events?session=${wizard.token}`),
    snapshots(`${room}/events?session=${opponent.token}`),
    snapshots(`/api/watch/${watchKey}/events`),
  ]
  const initial = await Promise.all(views.map((view) => until(view, ({joined}) => joined)))
  assert.deepEqual(
    initial.map(({canControl}) => canControl),
    [true, true, false],
  )
  const access = {roomCode: wizard.code, seatToken: wizard.token}
  const {structuredContent: before} = await mcp('tools/call', {
    arguments: access,
    name: 'get_state',
  })
  assert.equal(before.phase, 'main')
  const waiting = mcp('tools/call', {
    arguments: {...access, afterCursor: before.cursor, waitMs: MCP_WAIT_MS},
    name: 'wait_for_turn',
  })
  const [{revision}] = initial
  await Promise.all([
    check(`${room}/submit`, {
      body: {revision, source: "cast('fire-bolt', 'enemy')"},
      token: wizard.token,
    }),
    check(`${room}/submit`, {body: {revision, source: ''}, token: opponent.token}),
  ])
  const advanced = await Promise.all(
    views.map((view) => until(view, (snapshot) => snapshot.revision > revision)),
  )
  assert.deepEqual(
    advanced.map(({duel}) => duel.phase),
    ['react', 'react', 'react'],
  )
  const {structuredContent: after} = await waiting
  assert.ok(after.cursor > before.cursor)
  assert.equal(advanced[2].history.at(-1)?.source, undefined)
  const recovered = await (
    await check(`${room}/claim`, {
      body: {key: new URLSearchParams(new URL(links.playerPath, site).hash.slice(1)).get('player')},
    })
  ).json()
  const reconnected = await until(
    snapshots(`${room}/events?session=${recovered.token}`),
    () => true,
  )
  assert.equal(reconnected.revision, advanced[0].revision)
  assert.equal(reconnected.canControl, false)
  const initialized = await mcp('initialize', {
    capabilities: {},
    clientInfo: {name: 'castline-deploy', version: '1'},
    protocolVersion: '2025-03-26',
  })
  assert.equal(initialized.serverInfo.name, 'castline')
  console.log('Verified both seats, spectator updates, seat recovery and MCP.')
} finally {
  streams.abort()
}
