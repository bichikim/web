import {createHash} from 'node:crypto'
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {z} from 'zod'
import {journeyToken} from './journey-store'

const LOCAL_ORIGINS = ['http://127.0.0.1:4310', 'http://localhost:4310'] as const
const LOCAL_DAILY_LIMIT = 10
const budgetSchema = z.object({count: z.number().int().nonnegative(), day: z.string()})
export type StoryAccess = ReturnType<typeof createStoryAccess>

const approvedJourneys = (tokens: string | undefined): Set<string> =>
  new Set(
    (tokens ?? '')
      .split(',')
      .map((token) => journeyToken(token.trim()))
      .filter((token) => token !== undefined),
  )

const reserveGeneration = (
  authorization: string | undefined,
  approved: ReadonlySet<string>,
  limit: number,
  budgetPath: (token: string) => string,
) => {
  const token = journeyToken(authorization)
  if (token === undefined || !approved.has(token)) {
    return 'unauthorized' as const
  }
  if (!Number.isSafeInteger(limit) || limit <= 0) {
    return 'configuration' as const
  }

  // This server and its journey store use a single process per data directory.
  const path = budgetPath(token)
  const [day] = new Date().toISOString().split('T')
  const prior = existsSync(path)
    ? budgetSchema.parse(JSON.parse(readFileSync(path, 'utf8')))
    : undefined
  const count = prior?.day === day ? prior.count : 0
  if (count >= limit) {
    return 'budget' as const
  }
  mkdirSync(dirname(path), {mode: 0o700, recursive: true})
  writeFileSync(`${path}.tmp`, JSON.stringify({count: count + 1, day}), {mode: 0o600})
  renameSync(`${path}.tmp`, path)
  return null
}

export const createStoryAccess = (environment: NodeJS.ProcessEnv, directory: string) => {
  const origins = new Set<string>(LOCAL_ORIGINS)
  const origin = environment.TO_THE_X_ORIGIN?.trim()
  if (origin) {
    const url = new URL(origin)
    if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol)) {
      throw new Error('TO_THE_X_ORIGIN must be a single HTTP or HTTPS origin')
    }
    origins.add(origin)
  }

  // Issuing a journey is public. Only operator-approved tokens may invoke a provider.
  const paidJourneys = approvedJourneys(environment.TO_THE_X_PAID_JOURNEYS)
  const localJourneys = approvedJourneys(environment.TO_THE_X_OLLAMA_JOURNEYS)
  const paidLimit = Number(environment.TO_THE_X_PAID_STORY_DAILY_LIMIT)
  const localLimit = Number(environment.TO_THE_X_OLLAMA_STORY_DAILY_LIMIT ?? LOCAL_DAILY_LIMIT)
  return {
    allowsOrigin: (value: string | undefined) => value === undefined || origins.has(value),
    reserveLocalGeneration: (authorization: string | undefined) =>
      reserveGeneration(authorization, localJourneys, localLimit, (token) =>
        join(
          directory,
          'ollama-story-budget',
          `${createHash('sha256').update(token).digest('hex')}.json`,
        ),
      ),
    reservePaidGeneration: (authorization: string | undefined) =>
      reserveGeneration(authorization, paidJourneys, paidLimit, () =>
        join(directory, 'paid-story-budget.json'),
      ),
  }
}
