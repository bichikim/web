import {removeTrailingSlashes} from 'src/utils/remove-trailing-slashes'
import {z} from 'zod'

import {isSupertonicVoiceId} from '../supertonic'
import {type SupertonicVoiceId} from '@winter-love/supertonic/model'

const MAXIMUM_FEED_URL_LENGTH = 2048
export const DEFAULT_FEED_VOICE_ID = 'default'

export type FeedVoiceId = typeof DEFAULT_FEED_VOICE_ID | SupertonicVoiceId

const feedVoiceIdSchema = z.custom<FeedVoiceId>(
  (value) => value === DEFAULT_FEED_VOICE_ID || isSupertonicVoiceId(value),
)
export const isSupportedFeedUrl = (value: string) => {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export interface FeedConnection {
  readonly createdAt: string
  readonly id: string
  readonly updatedAt: string
  readonly url: string
  readonly version: 1
  readonly voiceId: FeedVoiceId
}

export const feedConnectionSchema: z.ZodType<FeedConnection> = z.object({
  createdAt: z.iso.datetime(),
  id: z.string().min(1),
  updatedAt: z.iso.datetime(),
  url: z.string().min(1).max(MAXIMUM_FEED_URL_LENGTH).refine(isSupportedFeedUrl),
  version: z.literal(1),
  voiceId: feedVoiceIdSchema,
})

interface ValidFeedUrl {
  readonly ok: true
  readonly value: string
}

interface InvalidFeedUrl {
  readonly ok: false
}

export type NormalizeFeedUrlResult = InvalidFeedUrl | ValidFeedUrl

/** Normalizes a feed document URL in place by removing trailing path slashes and its fragment. */
export const normalizeFeedDocumentUrl = (url: URL) => {
  url.pathname = removeTrailingSlashes(url.pathname)
  url.hash = ''
  return url
}

/** Normalizes a user-entered HTTP(S) feed address for storage and duplicate checks. */
export const normalizeFeedUrl = (input: string): NormalizeFeedUrlResult => {
  const value = input.trim()

  if (value.length === 0 || value.length > MAXIMUM_FEED_URL_LENGTH) {
    return {ok: false}
  }

  try {
    const url = new URL(value)

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return {ok: false}
    }

    return {ok: true, value: normalizeFeedDocumentUrl(url).href}
  } catch {
    return {ok: false}
  }
}
