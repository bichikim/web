import {Buffer} from 'node:buffer'
import {createHash} from 'node:crypto'
import {encode} from '@msgpack/msgpack'
import {z} from 'zod'
import {voiceProfileId} from '../../companion/voice-catalog.js'
import {DEFAULT_VOICE_SETTINGS} from '../../companion/voice-settings.js'
import {requireAccount} from './auth.js'
import {blockedUsageResponse, reserveAccountUsage, trackUsage} from './account-usage.js'
import {HTTP, json, readJson} from './http.js'
import type {CompanionOptions, CompanionVoiceSlot} from './types.js'
import {voiceCost} from './voice-cost.js'

const REFERENCE_TEXT = '몇 번이나 로도스 아일랜드가 구해준 몸이니 이젠 은혜를 갚도록 하겠다.'
const VOICE_RATE_LIMIT = 45
const VOICE_INPUT_BYTES = 2_048
const MAXIMUM_TEXT_LENGTH = 320
const REQUEST_TIMEOUT = 25_000
const SAMPLE_RATE = 24_000
const voiceInput = z.object({
  text: z.string().trim().min(1).max(MAXIMUM_TEXT_LENGTH),
  voiceProfileId: voiceProfileId.nullish(),
})

export const fishVoice = (env: CompanionOptions['env'], referenceId?: string) => {
  const {COMPANION_FISH_KEY: key, COMPANION_FISH_REFERENCE: reference} = env
  if (!key || (!referenceId && !reference)) {
    return undefined
  }
  // oxlint-disable eslint-js/camelcase -- Fish Audio request field.
  const speaker = referenceId
    ? {reference_id: referenceId}
    : {references: [{audio: Buffer.from(reference ?? '', 'base64'), text: REFERENCE_TEXT}]}
  // oxlint-enable eslint-js/camelcase
  return {
    headers: {Authorization: `Bearer ${key}`, model: DEFAULT_VOICE_SETTINGS.model},
    request: {
      ...speaker,
      format: 'pcm',
      latency: 'balanced',
      // oxlint-disable-next-line eslint-js/camelcase -- Fish Audio request field.
      sample_rate: SAMPLE_RATE,
    },
  }
}

export const hasVoiceConfiguration = ({env, voiceCatalog}: CompanionOptions) =>
  Boolean(env.COMPANION_FISH_KEY && (env.COMPANION_FISH_REFERENCE || voiceCatalog))

export const resolveFishSpeaker = async (
  {env, voiceCatalog}: CompanionOptions,
  selectedId: string | null | undefined,
  signal: AbortSignal,
) => {
  const referenceId = await voiceCatalog?.resolve(
    selectedId ?? undefined,
    Boolean(env.COMPANION_FISH_REFERENCE),
    signal,
  )
  const reference = env.COMPANION_FISH_REFERENCE
  if (referenceId === undefined && !reference) {
    return undefined
  }
  const hash = createHash('sha256')
  if (referenceId === undefined) {
    hash
      .update(`fish-audio:sample:${REFERENCE_TEXT}\0`)
      .update(Buffer.from(reference ?? '', 'base64'))
  } else {
    hash.update(`fish-audio:voice:${referenceId}`)
  }
  return {key: hash.digest('hex'), voice: fishVoice(env, referenceId)}
}

const voiceBody = (audio: ReadableStream<Uint8Array>, release: () => void) => {
  const reader = audio.getReader()
  return new ReadableStream<Uint8Array>({
    async cancel(reason) {
      try {
        await reader.cancel(reason)
      } finally {
        release()
      }
    },
    async pull(output) {
      try {
        const frame = await reader.read()
        if (frame.done) {
          output.close()
          release()
        } else {
          output.enqueue(frame.value)
        }
      } catch (cause) {
        release()
        throw cause
      }
    },
  })
}

export const releaseVoiceSlot = (
  release: () => Promise<void>,
  defer: CompanionOptions['defer'],
) => {
  const work = release()
  defer?.(work)
}

export const synthesizeVoice = async (request: Request, options: CompanionOptions) => {
  if (!hasVoiceConfiguration(options)) {
    return json({error: 'not_found'}, HTTP.NOT_FOUND)
  }
  const input = voiceInput.safeParse(await readJson(request, VOICE_INPUT_BYTES))
  if (!input.success) {
    return json({error: 'input'}, HTTP.BAD_REQUEST)
  }
  const account = await requireAccount(request, options)
  if (account instanceof Response) {
    return account
  }
  if (!(await options.rateLimit(`voice:account:${account.id}`, VOICE_RATE_LIMIT))) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const voice = (await resolveFishSpeaker(options, input.data.voiceProfileId, request.signal))
    ?.voice
  if (voice === undefined) {
    return json({error: 'not_found'}, HTTP.NOT_FOUND)
  }
  const {voiceQueue} = options
  if (voiceQueue === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  const slot = await voiceQueue.acquire(account.id, request.signal)
  if (slot === null) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  return streamVoiceResponse(
    {accountId: account.id, parent: request.signal, slot, text: input.data.text, voice},
    options,
  )
}

const streamVoiceResponse = async (
  {
    accountId,
    parent,
    slot,
    text,
    voice,
  }: {
    readonly accountId: string
    readonly parent: AbortSignal
    readonly slot: CompanionVoiceSlot
    readonly text: string
    readonly voice: NonNullable<ReturnType<typeof fishVoice>>
  },
  options: CompanionOptions,
) => {
  const signal = AbortSignal.any([parent, AbortSignal.timeout(REQUEST_TIMEOUT)])
  let released = false
  const release = () => {
    if (!released) {
      released = true
      signal.removeEventListener('abort', release)
      releaseVoiceSlot(slot.release, options.defer)
    }
  }
  signal.addEventListener('abort', release, {once: true})
  let finishUsage: ReturnType<typeof trackUsage>['finish'] | undefined
  try {
    const reservation =
      slot.model === 's3-pro'
        ? await reserveAccountUsage(accountId, options.quotaStore, signal)
        : undefined
    if (typeof reservation === 'string') {
      release()
      return blockedUsageResponse(reservation)
    }
    const usage = trackUsage(reservation, options.defer)
    finishUsage = usage.finish
    signal.throwIfAborted()
    const body = encode({...voice.request, text})
    const {fetch: requestFetch = fetch} = options
    const upstream = await requestFetch('https://api.fish.audio/v1/tts', {
      body: Buffer.from(body),
      headers: {...voice.headers, 'Content-Type': 'application/msgpack', model: slot.model},
      method: 'POST',
      redirect: 'error',
      signal,
    })
    if (upstream.ok) {
      usage.record?.(voiceCost(slot.model, text))
    }
    if (!upstream.ok || upstream.body === null) {
      await upstream.body?.cancel()
      release()
      return upstream.status === HTTP.TOO_MANY_REQUESTS
        ? json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
        : json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
    }
    return new Response(voiceBody(upstream.body, release), {
      headers: {'Cache-Control': 'no-store', 'Content-Type': 'application/octet-stream'},
    })
  } catch (cause) {
    release()
    throw cause
  } finally {
    const settlement = finishUsage?.()
    if (options.defer === undefined) {
      await settlement
    }
  }
}
