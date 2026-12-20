/** @vitest-environment node */
import {mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {expect, it, vi} from 'vitest'
import {createGame} from '../../game/create'
import {decodeSave} from '../../game/save'
import {COLONY_DEVELOPMENT_STATE_VERSION} from '../../game/save-versions'
import {STATE_VERSION} from '../../game/types'
import {createJourneyStore} from '../journey-store'
import {createJourneyTimeline} from '../journey-timeline'

const initial = createGame({cause: 'flare', seed: 731})

it('should restore a paused journey with immediate staffing and only valid saved orders', () => {
  const directory = mkdtempSync(join(tmpdir(), 'to-the-x-journey-'))
  vi.stubEnv('TO_THE_X_SESSION_DIR', directory)
  try {
    const store = createJourneyStore(true)
    const timeline = createJourneyTimeline(initial, 0)
    const created = store.create('127.0.0.1', () => timeline)
    if (created.kind !== 'created') {
      throw new Error('Expected initial journey')
    }
    const {token} = created
    const [home, ...planets] = initial.planets
    const [first, second, ...buildings] = home.buildings
    const training = `training:${second.id}`
    const build = {facility: 'farm', planet: home.id, type: 'facility'}
    const saved = {
      ...timeline,
      paused: true,
      pausedOrders: [0, 1],
      state: {
        ...initial,
        orders: [{amount: 2, building: second.id, planet: home.id, type: 'staff-facility'}, build],
        pausedTasks: [training, 'training:ship'],
        planets: [
          {
            ...home,
            buildings: [
              {...first, enabled: false},
              {...second, staff: 1, training: {amount: 5, progress: 0, required: 1}},
              ...buildings,
            ],
          },
          ...planets,
        ],
        sharedPausedTasks: [training, 'research:navigation'],
        version: 7,
      },
    }
    writeFileSync(join(directory, readdirSync(directory)[0]), JSON.stringify(saved))
    const restored = store.load(token)!
    expect(restored).toMatchObject({
      paused: true,
      pausedOrders: [0],
      revision: timeline.revision + 1,
      state: {
        orders: [build],
        pausedTasks: ['training:ship'],
        sharedPausedTasks: ['research:navigation'],
        version: STATE_VERSION,
      },
    })
    const [stopped, staffed] = restored.state.planets[0].buildings
    expect(stopped.staff).toBe(0)
    expect(staffed.staff).toBe(second.staff)
    expect(staffed).not.toHaveProperty('training')
    expect(restored.state.planets[0].population).toBe(home.population)
    store.save(token, restored)
    expect(store.load(token)?.revision).toBe(restored.revision)
  } finally {
    vi.unstubAllEnvs()
    rmSync(directory, {force: true, recursive: true})
  }
})

it('should migrate the development allowance in a legacy journey like a local save', () => {
  const directory = mkdtempSync(join(tmpdir(), 'to-the-x-journey-development-'))
  vi.stubEnv('TO_THE_X_SESSION_DIR', directory)
  try {
    const store = createJourneyStore(false)
    const timeline = createJourneyTimeline(initial, 0)
    const created = store.create('127.0.0.1', () => timeline)
    if (created.kind !== 'created') {
      throw new Error('Expected initial journey')
    }
    const [home, ...rest] = initial.planets
    const state = {
      ...initial,
      planets: [{...home, maxSpace: home.maxSpace + 30}, ...rest],
      version: COLONY_DEVELOPMENT_STATE_VERSION - 1,
    }
    writeFileSync(join(directory, readdirSync(directory)[0]), JSON.stringify({...timeline, state}))
    const expected = decodeSave(JSON.stringify(state))?.planets[0]?.maxSpace
    expect(expected).toBeDefined()
    expect(store.load(created.token)?.state.planets[0]?.maxSpace).toBe(expected)
  } finally {
    vi.unstubAllEnvs()
    rmSync(directory, {force: true, recursive: true})
  }
})

it('should refresh access without advancing the clock of a save that predates clockAt', () => {
  const directory = mkdtempSync(join(tmpdir(), 'to-the-x-legacy-'))
  vi.stubEnv('TO_THE_X_SESSION_DIR', directory)
  try {
    const store = createJourneyStore(false)
    const originalTime = Date.now() - 3 * 86_400_000
    const timeline = createJourneyTimeline(initial, originalTime)
    const created = store.create('127.0.0.1', () => timeline)
    if (created.kind !== 'created') {
      throw new Error('Expected initial journey')
    }
    const file = join(directory, readdirSync(directory)[0])
    writeFileSync(file, JSON.stringify({...timeline, clockAt: undefined}))
    const modified = new Date(originalTime)
    utimesSync(file, modified, modified)

    expect(store.load(created.token)?.clockAt).toBe(originalTime)
    expect(store.load(created.token)?.clockAt).toBe(originalTime)
  } finally {
    vi.unstubAllEnvs()
    rmSync(directory, {force: true, recursive: true})
  }
})

it('should restore only the bounded prefix of an older pending queue and preserve its held orders', () => {
  const directory = mkdtempSync(join(tmpdir(), 'to-the-x-pending-'))
  vi.stubEnv('TO_THE_X_SESSION_DIR', directory)
  try {
    const store = createJourneyStore(false)
    const timeline = createJourneyTimeline(initial, 0)
    const created = store.create('127.0.0.1', () => timeline)
    if (created.kind !== 'created') {
      throw new Error('Expected initial journey')
    }
    const orders = Array.from({length: 18}, (_, index) => ({
      policy: index % 2 === 0 ? 'grow' : 'maintain',
      type: 'birth',
    }))
    writeFileSync(
      join(directory, readdirSync(directory)[0]),
      JSON.stringify({
        ...timeline,
        paused: true,
        pausedOrders: [0, 15, 16, 17],
        state: {...initial, orders},
      }),
    )
    const restored = store.load(created.token)
    expect(restored?.state.orders).toEqual(orders.slice(0, 16))
    expect(restored?.pausedOrders).toEqual([0, 15])
    expect(restored?.revision).toBe(timeline.revision + 1)
  } finally {
    vi.unstubAllEnvs()
    rmSync(directory, {force: true, recursive: true})
  }
})

it('should count failed journey preparation against its caller before writing a save', () => {
  const directory = mkdtempSync(join(tmpdir(), 'to-the-x-admission-'))
  vi.stubEnv('TO_THE_X_SESSION_DIR', directory)
  try {
    const store = createJourneyStore(false)
    const fail = vi.fn(() => {
      throw new Error('Generation failed')
    })
    const invalid = vi.fn(() => null)
    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect(() => store.create('127.0.0.1', fail)).toThrow('Generation failed')
    }
    expect(store.create('127.0.0.1', invalid)).toEqual({kind: 'invalid'})
    expect(store.create('127.0.0.1', fail)).toEqual({kind: 'capacity'})
    expect(fail).toHaveBeenCalledTimes(3)
    expect(readdirSync(directory)).toEqual([])
    expect(store.create('127.0.0.2', () => createJourneyTimeline(initial, 0)).kind).toBe('created')
  } finally {
    vi.unstubAllEnvs()
    rmSync(directory, {force: true, recursive: true})
  }
})
