import {z} from 'zod'

const PRIVATE_TOSS_ORIGINS = new Set([
  'https://pomo-app.private-apps.tossmini.com',
  'https://pomo-app.private-web.tossmini.com',
])

export const isPrivateTossOrigin = (origin: string): boolean => PRIVATE_TOSS_ORIGINS.has(origin)

// Console deployment IDs use the UUID layout without requiring an RFC variant.
export const tossDeploymentIdSchema = z.guid()

const tossReturnQuery = z.object({calendarHandoff: z.string().min(1)})

/** Reads the platform's encoded query when it has not already been expanded by the WebView. */
export const readTossReturnHandoff = (query: string | string[] | undefined): string | undefined => {
  if (typeof query !== 'string') {
    return undefined
  }
  try {
    const result = tossReturnQuery.safeParse(JSON.parse(query))
    return result.success ? result.data.calendarHandoff : undefined
  } catch {
    return undefined
  }
}
