import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {z} from 'zod'
import {journeyToken} from './journey-store'

const LOCAL_ORIGINS = ['http://127.0.0.1:4310', 'http://localhost:4310'] as const
const budgetSchema = z.object({count: z.number().int().nonnegative(), day: z.string()})
export type StoryAccess = ReturnType<typeof createStoryAccess>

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

  // Issuing a journey is public. Only tokens approved by the server operator may spend.
  const approved = new Set(
    (environment.TO_THE_X_PAID_JOURNEYS ?? '')
      .split(',')
      .map((token) => journeyToken(token.trim()))
      .filter((token) => token !== undefined),
  )
  const limit = Number(environment.TO_THE_X_PAID_STORY_DAILY_LIMIT)
  const path = join(directory, 'paid-story-budget.json')
  return {
    allowsOrigin: (value: string | undefined) => value === undefined || origins.has(value),
    reservePaidGeneration: (authorization: string | undefined) => {
      const token = journeyToken(authorization)
      if (token === undefined || !approved.has(token)) {
        return 'unauthorized' as const
      }
      if (!Number.isSafeInteger(limit) || limit <= 0) {
        return 'configuration' as const
      }
      // This server and its journey store use a single process per data directory.
      const [day] = new Date().toISOString().split('T')
      const prior = existsSync(path)
        ? budgetSchema.parse(JSON.parse(readFileSync(path, 'utf8')))
        : undefined
      const count = prior?.day === day ? prior.count : 0
      if (count >= limit) {
        return 'budget' as const
      }
      mkdirSync(directory, {mode: 0o700, recursive: true})
      writeFileSync(`${path}.tmp`, JSON.stringify({count: count + 1, day}), {mode: 0o600})
      renameSync(`${path}.tmp`, path)
      return null
    },
  }
}
