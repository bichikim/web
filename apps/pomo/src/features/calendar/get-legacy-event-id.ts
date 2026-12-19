import {z} from 'zod'

const scopedIdentitySchema = z.tuple([z.string(), z.string()])

/** Returns the Google event identity used before IDs were scoped by calendar. */
export const getLegacyEventId = (eventId: string): string | null => {
  const separator = eventId.indexOf(':')
  if (separator < 1) {
    return null
  }

  try {
    const value: unknown = JSON.parse(eventId.slice(separator + 1))
    const parsed = scopedIdentitySchema.safeParse(value)
    return parsed.success ? `${eventId.slice(0, separator)}:${parsed.data[1]}` : null
  } catch {
    return null
  }
}
