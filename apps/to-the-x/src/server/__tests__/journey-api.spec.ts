/** @vitest-environment node */
import {once} from 'node:events'
import {mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync} from 'node:fs'
import {createServer, type Server} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import * as generation from '../../game/create'
import {JOURNEY_PATH, type JourneyReply} from '../../game/journey-contract'
import {createJourneyHandler} from '../journey-api'

const options = {cause: 'flare', galaxy: 'spiral', seed: 731, startSystem: 'single'}
let directory: string
let server: Server
let url: string
const start = () =>
  fetch(url, {
    body: JSON.stringify(options),
    headers: {'Content-Type': 'application/json'},
    method: 'POST',
  })

const listen = async () => {
  const handler = createJourneyHandler(false)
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
