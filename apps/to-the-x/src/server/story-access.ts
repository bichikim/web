import {createHash} from 'node:crypto'
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {z} from 'zod'
import {journeyToken} from './journey-store'

const LOCAL_ORIGINS = ['http://127.0.0.1:4310', 'http://localhost:4310'] as const
const LOCAL_DAILY_LIMIT = 10
const countSchema = z.number().int().nonnegative()
const budgetSchema = z.object({
  count: countSchema,
  day: z.iso.date(),
  journeys: z.record(z.string().regex(/^[0-9a-f]{64}$/u), countSchema).optional(),
})
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
export type StoryAccess = ReturnType<typeof createStoryAccess>

const approvedJourneys = (tokens: string | undefined): Set<string> =>
  new Set(
    (tokens ?? '')
      .split(',')
      .map((token) => journeyToken(token.trim()))
      .filter((token) => token !== undefined),
  )

interface JourneyBudget {
  readonly key: string
  readonly limit: number
}

const readBudget = (path: string) => {
  if (!existsSync(path)) {
    return undefined
  }
  const contents = readFileSync(path, 'utf8')
  try {
    const record = budgetSchema.safeParse(JSON.parse(contents))
    return record.success ? record.data : null
  } catch {
    return null
  }
}

const reserveBudget = (path: string, limit: number, journey?: JourneyBudget) => {
  // This server and its journey store use a single process per data directory.
  const [day] = new Date().toISOString().split('T')
  const prior = readBudget(path)
  if (prior === null) {
    console.error('Story generation denied because a budget record is invalid', {
      provider: journey === undefined ? 'local' : 'paid',
    })
    return false
  }
  const current = prior?.day === day ? prior : undefined
  const count = current?.count ?? 0
  const journeyCount = journey === undefined ? 0 : (current?.journeys?.[journey.key] ?? 0)
  if (count >= limit || (journey !== undefined && journeyCount >= journey.limit)) {
    return false
  }

  const record = {
    count: count + 1,
    day,
    ...(journey === undefined
      ? {}
      : {journeys: {...current?.journeys, [journey.key]: journeyCount + 1}}),
  }
  mkdirSync(dirname(path), {mode: 0o700, recursive: true})
  writeFileSync(`${path}.tmp`, JSON.stringify(record), {mode: 0o600})
  renameSync(`${path}.tmp`, path)
  return true
}

const authorize = (
  authorization: string | undefined,
  approved: ReadonlySet<string>,
  limit: number,
  reserve: (token: string) => boolean,
) => {
  const token = journeyToken(authorization)
  if (token === undefined || !approved.has(token)) {
    return {kind: 'unauthorized'} as const
  }
  if (!Number.isSafeInteger(limit) || limit <= 0) {
    return {kind: 'configuration'} as const
  }
  return {kind: 'authorized', reserve: () => reserve(token)} as const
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
  const paidShare = Number.isSafeInteger(paidLimit)
    ? Math.floor(paidLimit / Math.max(1, paidJourneys.size))
    : 0
  return {
    allowsOrigin: (value: string | undefined) => value === undefined || origins.has(value),
    localGeneration: (authorization: string | undefined) =>
      authorize(authorization, localJourneys, localLimit, (token) =>
        reserveBudget(join(directory, 'ollama-story-budget', `${digest(token)}.json`), localLimit),
      ),
    paidGeneration: (authorization: string | undefined) =>
      authorize(authorization, paidJourneys, paidShare, (token) =>
        reserveBudget(join(directory, 'paid-story-budget.json'), paidLimit, {
          key: digest(token),
          limit: paidShare,
        }),
      ),
  }
}
