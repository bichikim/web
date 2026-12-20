import {createHash, randomUUID} from 'node:crypto'
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {createJourneyRetention, journeyLastAccess} from './journey-retention'
import {applyResearch} from '../game/apply-research'
import {LEGACY_JOURNEY_DAY, monthMilliseconds} from '../game/journey-time'
import {MAXIMUM_PENDING_ORDERS} from '../game/orders'
import {normalizeWorkforce} from '../game/facility-workforce'
import {restoreColonyDevelopment, restoreHomeDevelopment} from '../game/generation/development-area'
import {COLONY_DEVELOPMENT_STATE_VERSION} from '../game/save-versions'
import {clearRetiredTrainingPauses, isRetiredTrainingTask} from '../game/restore-task-pauses'
import {type GameState, type Order, type ResourceId, STATE_VERSION} from '../game/types'
import {type JourneyTimeline, rescaleJourneyCalendar, setDevelopmentSpeed} from './journey-timeline'

const TOKEN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u
const LEGACY_MONTH_MILLISECONDS = 60_000
const LEGACY_FAST_MILLISECONDS = 1_500
const MAX_SAVE_BYTES = 2_000_000
type SavedOrder =
  | Order
  | {readonly type: 'upgrade'}
  | {readonly type: 'staff-facility'}
  | {readonly type: 'unstaff-facility'}
  | {readonly type: 'evacuate'; readonly amount: number; readonly ship?: string}
  | {
      readonly type: 'load'
      readonly amount: number
      readonly resource: ResourceId
      readonly ship?: string
    }
interface SavedJourneyState extends Omit<GameState, 'orders' | 'version'> {
  readonly orders: readonly SavedOrder[]
  readonly version: number
}

const restoreJourneyState = (
  saved: SavedJourneyState,
  pausedOrders: readonly number[] | undefined,
  revision: number,
) => {
  const retained = saved.orders
    .flatMap((order, index) => {
      if (
        order.type === 'upgrade' ||
        order.type === 'staff-facility' ||
        order.type === 'unstaff-facility' ||
        (order.type === 'task-control' && isRetiredTrainingTask(order.task))
      ) {
        return []
      }
      const restored: Order =
        order.type === 'evacuate' || order.type === 'load'
          ? {
              amount: order.amount,
              direction: 'to-ship',
              planet: saved.origin.planet,
              resource: order.type === 'load' ? order.resource : 'population',
              ship: order.ship,
              type: 'transfer',
            }
          : order
      return [{index, order: restored}]
    })
    .slice(0, MAXIMUM_PENDING_ORDERS)
  const state: GameState = {
    ...saved,
    orders: retained.map(({order}) => order),
    version: STATE_VERSION,
  }
  const migrated = saved.version < STATE_VERSION
  const staffed = migrated
    ? clearRetiredTrainingPauses({...state, planets: state.planets.map(normalizeWorkforce)})
    : state
  const developed =
    saved.version < COLONY_DEVELOPMENT_STATE_VERSION
      ? restoreColonyDevelopment(staffed)
      : restoreHomeDevelopment(staffed)
  const researched = applyResearch(developed)
  const removed = retained.length !== saved.orders.length
  return {
    pausedOrders:
      removed && pausedOrders !== undefined
        ? retained.flatMap((entry, index) => (pausedOrders.includes(entry.index) ? [index] : []))
        : pausedOrders,
    revision:
      revision +
      (migrated ||
      removed ||
      researched !== state ||
      retained.some(({index, order}) => order !== saved.orders[index])
        ? 1
        : 0),
    state: researched,
  }
}

export const journeyToken = (authorization: string | undefined): string | undefined => {
  const value = authorization?.replace(/^Bearer /u, '')
  return value !== undefined && TOKEN.test(value) ? value : undefined
}

export const journeyDirectory = (development: boolean) =>
  process.env.TO_THE_X_SESSION_DIR ?? join(homedir(), '.to-the-x', development ? 'dev' : 'game')

const key = (token: string) => createHash('sha256').update(token).digest('hex')

export const createJourneyStore = (development: boolean) => {
  const directory = journeyDirectory(development)
  const retention = createJourneyRetention(directory, development)
  const path = (token: string) => retention.file(key(token))
  const load = (token: string): JourneyTimeline | undefined => {
    const id = key(token)
    const file = retention.file(id)
    if (file === undefined) {
      return undefined
    }
    const metadata = statSync(file)
    const saved = JSON.parse(readFileSync(file, 'utf8')) as Omit<
      JourneyTimeline,
      'clockAt' | 'dayMinutes' | 'developmentSpeed' | 'paused' | 'state'
    > &
      Partial<Pick<JourneyTimeline, 'clockAt' | 'dayMinutes' | 'developmentSpeed' | 'paused'>> & {
        readonly monthMilliseconds?: number
        readonly state: SavedJourneyState
      }
    const {monthMilliseconds: savedMonth, ...record} = saved
    const isLegacy = saved.dayMinutes === undefined && savedMonth === undefined
    const dayMinutes = saved.dayMinutes ?? LEGACY_JOURNEY_DAY
    const legacyFast =
      isLegacy &&
      (saved.workAt !== null ||
        Object.values(saved.cruise).some(
          (window) => window.endsAt - window.startedAt === LEGACY_FAST_MILLISECONDS,
        ))
    const timeline = rescaleJourneyCalendar(
      {
        ...record,
        ...restoreJourneyState(saved.state, saved.pausedOrders, saved.revision),
        clockAt: saved.clockAt ?? Math.trunc(metadata.mtimeMs),
        dayMinutes,
        developmentSpeed: saved.developmentSpeed === true || legacyFast,
        paused: saved.paused ?? false,
      },
      isLegacy ? LEGACY_MONTH_MILLISECONDS : (savedMonth ?? monthMilliseconds(dayMinutes)),
    )
    const opened = retention.open(id, file)
    const now = Date.now()
    if (retention.shouldTouch(journeyLastAccess(metadata), now)) {
      const accessed = new Date(now)
      utimesSync(opened, accessed, metadata.mtime)
    }
    return setDevelopmentSpeed(timeline, development && saved.developmentSpeed === true)
  }
  const write = (file: string, record: JourneyTimeline): boolean => {
    const serialized = JSON.stringify(record)
    if (Buffer.byteLength(serialized) > MAX_SAVE_BYTES) {
      return false
    }
    mkdirSync(directory, {mode: 0o700, recursive: true})
    const temporary = `${file}.tmp`
    try {
      writeFileSync(temporary, serialized, {mode: 0o600})
      renameSync(temporary, file)
      return true
    } catch (error) {
      rmSync(temporary, {force: true})
      throw error
    }
  }
  const create = (caller: string, prepare: () => JourneyTimeline | null) => {
    if (!retention.reserveStart(caller)) {
      return {kind: 'capacity'} as const
    }
    const record = prepare()
    if (record === null) {
      return {kind: 'invalid'} as const
    }
    const token = randomUUID()
    if (!retention.create(caller, key(token), (file) => write(file, record))) {
      return {kind: 'capacity'} as const
    }
    return {kind: 'created', record, token} as const
  }
  const save = (token: string, record: JourneyTimeline): boolean => {
    const file = path(token)
    if (file === undefined) {
      throw new Error('Journey is missing')
    }
    return write(file, record)
  }
  return {create, has: (token: string) => path(token) !== undefined, load, save}
}
