/** @vitest-environment node */
import {once} from 'node:events'
import {mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync} from 'node:fs'
import {createServer, type Server} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import * as generation from '../../game/create'
import {encodeSave} from '../../game/save'
import {explorationFixture} from '../../game/__tests__/fixtures/exploration'
import {storySchema} from '../../game/events/story-contract'
import {JOURNEY_PATH, type JourneyReply} from '../../game/journey-contract'
import {createJourneyHandler} from '../journey-api'

const options = {cause: 'flare', galaxy: 'spiral', seed: 731, startSystem: 'single'}
let directory: string
let server: Server
let url: string
const start = (source?: string) =>
  fetch(url, {
    body: JSON.stringify(options),
    headers: {
      'Content-Type': 'application/json',
      ...(source === undefined ? {} : {'X-Real-IP': source}),
    },
    method: 'POST',
  })

const listen = async (development = false) => {
  const handler = createJourneyHandler(development)
  server = createServer((request, response) => {
    handler(request, response).catch(() => response.writeHead(500).end())
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (address === null || typeof address === 'string') {
    throw new TypeError('Expected TCP listener')
  }
  url = `http://127.0.0.1:${address.port}${JOURNEY_PATH}`
}

const stop = async () => {
  server.closeAllConnections()
  await new Promise<void>((resolve) => {
    server.close(() => resolve())
  })
}

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'to-the-x-admission-'))
  vi.stubEnv('TO_THE_X_SESSION_DIR', directory)
  vi.stubEnv('TO_THE_X_MAX_JOURNEYS', '1')
  await listen()
})

afterEach(async () => {
  await stop()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  rmSync(directory, {force: true, recursive: true})
})

it('should reject a new journey at capacity before generation and leave the existing journey available', async () => {
  const createGame = vi.spyOn(generation, 'createGame')
  const [first, second] = await Promise.all([start(), start()])
  const [accepted, rejected] = [first, second].sort((a, b) => a.status - b.status)
  expect(accepted.status).toBe(200)
  expect(rejected.status).toBe(429)
  expect(createGame).toHaveBeenCalledTimes(1)
  expect(readdirSync(directory)).toHaveLength(1)

  const {token} = (await accepted.json()) as JourneyReply
  const existing = await fetch(url, {headers: {Authorization: `Bearer ${token}`}})
  expect(existing.status).toBe(200)
})

it('should keep active journeys at capacity after restart and reclaim expired saves on startup admission', async () => {
  const initial = await start()
  const {token} = (await initial.json()) as JourneyReply
  expect((await fetch(url, {headers: {Authorization: `Bearer ${token}`}})).status).toBe(200)
  const [firstSave] = readdirSync(directory)
  const unrelated = 'paid-story-budget.json'
  writeFileSync(join(directory, unrelated), '{}')

  await stop()
  await listen()
  expect((await start()).status).toBe(429)

  const expired = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000)
  utimesSync(join(directory, firstSave), expired, expired)
  await stop()
  await listen()
  expect((await start()).status).toBe(200)
  expect(readdirSync(directory)).toContain(unrelated)
  expect(readdirSync(directory)).not.toContain(firstSave)
  const previous = await fetch(url, {headers: {Authorization: `Bearer ${token}`}})
  expect(previous.status).toBe(404)
})

it('should accept a schema-valid Korean story whose UTF-8 JSON exceeds the ordinary body limit', async () => {
  await stop()
  await listen(true)
  const fixture = explorationFixture()
  const initial = await fetch(url, {
    body: JSON.stringify({legacy: encodeSave(fixture.state)}),
    headers: {'Content-Type': 'application/json'},
    method: 'POST',
  })
  expect(initial.status).toBe(200)
  const {snapshot, token} = (await initial.json()) as JourneyReply
  const prose = '한'.repeat(4000)
  const story = storySchema.parse({
    ...fixture.story,
    outcomes: fixture.story.outcomes.map((outcome) => ({
      ...outcome,
      flow: {
        action: fixture.story.choices.find(({id}) => id === outcome.choiceId)!.text,
        change: '한'.repeat(600),
        result: '한'.repeat(600),
      },
      story: prose,
    })),
    story: prose,
  })
  const body = JSON.stringify({
    action: {event: fixture.event.id, kind: 'story', story},
    revision: snapshot.revision,
  })
  expect(Buffer.byteLength(body)).toBeGreaterThan(65_536)
  const accepted = await fetch(url, {
    body,
    headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
    method: 'POST',
  })
  expect(accepted.status).toBe(200)
  const reply = (await accepted.json()) as JourneyReply
  expect(reply.snapshot.state.explorations?.[0].state).toEqual({kind: 'ready', story})
})

it('should keep a second client eligible when one client is already at its saved journey limit', async () => {
  await stop()
  vi.stubEnv('TO_THE_X_MAX_JOURNEYS', '2')
  vi.stubEnv('TO_THE_X_TRUST_PROXY', 'true')
  await listen()
  expect((await start()).status).toBe(400)
  expect((await start('192.0.2.1')).status).toBe(200)
  await stop()
  await listen()
  expect((await start('::ffff:192.0.2.1')).status).toBe(429)
  expect((await start('192.0.2.2')).status).toBe(200)
})

it('should reclaim an unopened journey sooner than one opened by its owner', async () => {
  const initial = await start()
  const {token} = (await initial.json()) as JourneyReply
  const [pending] = readdirSync(directory)
  const unused = new Date(Date.now() - 16 * 60_000)
  utimesSync(join(directory, pending), unused, unused)
  await stop()
  await listen()
  expect((await start()).status).toBe(200)
  expect((await fetch(url, {headers: {Authorization: `Bearer ${token}`}})).status).toBe(404)
})

it('should return a capacity result without losing the current journey if a change exceeds storage', async () => {
  await stop()
  await listen(true)
  const fixture = explorationFixture()
  const initial = await fetch(url, {
    body: JSON.stringify({legacy: encodeSave(fixture.state)}),
    headers: {'Content-Type': 'application/json'},
    method: 'POST',
  })
  const {token, snapshot} = (await initial.json()) as JourneyReply
  const [name] = readdirSync(directory)
  const record = {
    clockAt: snapshot.clock.serverNow,
    cruise: {},
    dayMinutes: 1,
    developmentSpeed: false,
    monthAt: snapshot.clock.monthAt,
    paused: true,
    revision: snapshot.revision,
    state: {...fixture.state, log: [{text: '', tone: 'info', turn: fixture.state.turn}]},
    workAt: null,
  }
  const available = 1_999_500 - Buffer.byteLength(JSON.stringify(record))
  record.state.log[0].text = 'x'.repeat(available)
  writeFileSync(join(directory, name), JSON.stringify(record))
  const headers = {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'}
  const response = await fetch(url, {
    body: JSON.stringify({
      action: {event: fixture.event.id, kind: 'story', story: fixture.story},
      revision: snapshot.revision,
    }),
    headers,
    method: 'POST',
  })
  expect(response.status).toBe(409)
  const reply = (await response.json()) as JourneyReply
  expect(reply.reason).toBe('capacity')
  expect(reply.snapshot.state.explorations?.[0].state.kind).toBe('pending')
  expect((await fetch(url, {headers})).status).toBe(200)
})

it('should group rotating IPv6 addresses within the same prefix for admission', async () => {
  await stop()
  vi.stubEnv('TO_THE_X_MAX_JOURNEYS', '2')
  vi.stubEnv('TO_THE_X_TRUST_PROXY', 'true')
  await listen()
  expect((await start('2001:db8:1:1::1')).status).toBe(200)
  expect((await start('2001:db8:1:1::2')).status).toBe(429)
  expect((await start('2001:db8:1:2::1')).status).toBe(200)
})
