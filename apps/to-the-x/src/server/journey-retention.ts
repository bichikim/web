import {existsSync, readdirSync, type Stats, statSync, unlinkSync} from 'node:fs'
import {join} from 'node:path'

const HOUR_MILLISECONDS = 3_600_000
const DAY_MILLISECONDS = 86_400_000
const RETENTION_DAYS = 90
const RETENTION_MILLISECONDS = RETENTION_DAYS * DAY_MILLISECONDS
const DEFAULT_LIMIT = 512
const SAVE_NAME = /^[0-9a-f]{64}\.json(?:\.tmp)?$/u

export const journeyLastAccess = (file: Stats): number => Math.max(file.atimeMs, file.mtimeMs)

const retainedJourneys = (directory: string, cutoff: number): number => {
  if (!existsSync(directory)) {
    return 0
  }
  return readdirSync(directory, {withFileTypes: true}).reduce((count, entry) => {
    if (!entry.isFile() || !SAVE_NAME.test(entry.name)) {
      return count
    }
    const file = join(directory, entry.name)
    if (entry.name.endsWith('.tmp') || journeyLastAccess(statSync(file)) <= cutoff) {
      unlinkSync(file)
      return count
    }
    return count + 1
  }, 0)
}

export const createJourneyRetention = (directory: string, development: boolean) => {
  const configured = Number(process.env.TO_THE_X_MAX_JOURNEYS ?? DEFAULT_LIMIT)
  if (!Number.isSafeInteger(configured) || configured <= 0) {
    throw new Error('TO_THE_X_MAX_JOURNEYS must be a positive integer')
  }
  let count = 0
  let sweepAt = 0
  return {
    canCreate: () => {
      const now = Date.now()
      if (now >= sweepAt) {
        count = retainedJourneys(
          directory,
          development ? Number.NEGATIVE_INFINITY : now - RETENTION_MILLISECONDS,
        )
        sweepAt = now + HOUR_MILLISECONDS
      }
      return count < configured
    },
    created: () => {
      count += 1
    },
    shouldTouch: (lastAccess: number, now: number) =>
      !development && now - lastAccess >= DAY_MILLISECONDS,
  }
}
