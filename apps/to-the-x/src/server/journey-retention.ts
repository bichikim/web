import {createHash} from 'node:crypto'
import {existsSync, readdirSync, renameSync, type Stats, statSync, unlinkSync} from 'node:fs'
import {join} from 'node:path'

const MINUTE_MILLISECONDS = 60_000
const DAY_MILLISECONDS = 86_400_000
const RETENTION_DAYS = 90
const PROVISIONAL_MINUTES = 15
const PROVISIONAL_MILLISECONDS = PROVISIONAL_MINUTES * MINUTE_MILLISECONDS
const DEFAULT_LIMIT = 512
const PER_CALLER_LIMIT = 8
const STARTS_PER_WINDOW = 4
const SAVE_NAME = /^(?:(?<caller>[0-9a-f]{64})-)?(?<id>[0-9a-f]{64})(?<provisional>\.new)?\.json$/u

interface JourneyFile {
  readonly caller?: string
  readonly name: string
  readonly provisional: boolean
}

export const journeyLastAccess = (file: Stats): number => Math.max(file.atimeMs, file.mtimeMs)

const indexFiles = (directory: string): Map<string, JourneyFile> => {
  const files = new Map<string, JourneyFile>()
  if (existsSync(directory)) {
    readdirSync(directory, {withFileTypes: true}).forEach((entry) => {
      const name = entry.name.replace(/\.tmp$/u, '')
      const match = SAVE_NAME.exec(name)?.groups
      if (match === undefined || !entry.isFile()) {
        return
      }
      if (name === entry.name) {
        files.set(match.id, {
          caller: match.caller,
          name,
          provisional: match.provisional !== undefined,
        })
      } else {
        unlinkSync(join(directory, entry.name))
      }
    })
  }
  return files
}

const expired = (file: JourneyFile, metadata: Stats, now: number): boolean =>
  file.provisional
    ? now - metadata.mtimeMs >= PROVISIONAL_MILLISECONDS
    : now - journeyLastAccess(metadata) >= RETENTION_DAYS * DAY_MILLISECONDS

export const createJourneyRetention = (directory: string, development: boolean) => {
  const maximum = Number(process.env.TO_THE_X_MAX_JOURNEYS ?? DEFAULT_LIMIT)
  if (!Number.isSafeInteger(maximum) || maximum <= 0) {
    throw new Error('TO_THE_X_MAX_JOURNEYS must be a positive integer')
  }
  const callerLimit = Math.min(PER_CALLER_LIMIT, Math.ceil(maximum / 2))
  let retained: Map<string, JourneyFile> | undefined
  const files = () => (retained ??= indexFiles(directory))
  const starts = new Map<string, number>()
  const trackedCallers = Math.max(DEFAULT_LIMIT, maximum)
  let nextSweep = 0
  let nextWindow = 0

  const reserveStart = (caller: string) => {
    const now = Date.now()
    const index = files()
    if (!development && now >= nextSweep) {
      index.forEach((file, id) => {
        const path = join(directory, file.name)
        if (expired(file, statSync(path), now)) {
          unlinkSync(path)
          index.delete(id)
        }
      })
      nextSweep = now + MINUTE_MILLISECONDS
    }
    if (now >= nextWindow) {
      starts.clear()
      nextWindow = now + PROVISIONAL_MILLISECONDS
    }
    if (index.size >= maximum) {
      return false
    }
    if (development) {
      return true
    }
    const digest = createHash('sha256').update(caller).digest('hex')
    const reserved = [...index.values()].filter((file) => file.caller === digest).length
    const attempts = starts.get(digest)
    if (
      reserved >= callerLimit ||
      (attempts ?? 0) >= STARTS_PER_WINDOW ||
      (attempts === undefined && starts.size >= trackedCallers)
    ) {
      return false
    }
    starts.set(digest, (attempts ?? 0) + 1)
    return true
  }

  const create = (caller: string, id: string, write: (file: string) => boolean) => {
    const digest = createHash('sha256').update(caller).digest('hex')
    const name = `${digest}-${id}.new.json`
    if (!write(join(directory, name))) {
      return false
    }
    files().set(id, {caller: digest, name, provisional: true})
    return true
  }

  const open = (id: string, file: string) => {
    const entry = files().get(id)
    if (entry?.provisional !== true) {
      return file
    }
    const name = entry.name.replace(/\.new\.json$/u, '.json')
    const opened = join(directory, name)
    renameSync(file, opened)
    files().set(id, {...entry, name, provisional: false})
    return opened
  }

  return {
    create,
    file: (id: string) => {
      const entry = files().get(id)
      return entry === undefined ? undefined : join(directory, entry.name)
    },
    open,
    reserveStart,
    shouldTouch: (lastAccess: number, now: number) =>
      !development && now - lastAccess >= DAY_MILLISECONDS,
  }
}
