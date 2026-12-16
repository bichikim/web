import type {EmotionOption} from '../../companion/narrated-reply.js'
import type {NarrationFrame} from '../../companion/reply-stream.js'
import {reserveAccountUsage, trackUsage, VoiceUsageBlocked} from './account-usage.js'
import {createFishVoiceStream} from './fish-voice-stream.js'
import type {VoiceArchiveKey, VoiceArchiveLease} from './postgres-voice-archive.js'
import {type OpenLiveVoice, VoicePendingError} from './reply-response.js'
import type {CompanionOptions} from './types.js'
import {hasVoiceConfiguration, releaseVoiceSlot, resolveFishSpeaker} from './voice.js'
import {voiceCost} from './voice-cost.js'

// Keep time for archive cleanup and PO settlement within the 70-second function limit.
const VOICE_WORK_BUDGET_MS = 55_000
export const voiceWorkDeadline = () => AbortSignal.timeout(VOICE_WORK_BUDGET_MS)

interface LiveNarration {
  readonly userId: string
  readonly emotions: readonly EmotionOption[]
  readonly voiceProfileId?: string | null | undefined
  readonly timedVoice?: boolean | undefined
  readonly archiveKey?: Promise<VoiceArchiveKey | undefined> | undefined
  readonly archiveLease?: VoiceArchiveLease | undefined
  readonly recordCost?: ((amount: number) => void) | undefined
  readonly deadline?: AbortSignal | undefined
  readonly speaker?: NonNullable<Awaited<ReturnType<typeof resolveFishSpeaker>>>
}

const manageVoiceArchive = (request: LiveNarration, {defer, voiceArchive}: CompanionOptions) => {
  let lease = request.archiveLease
  return {
    async claim(speakerKey: string, signal: AbortSignal) {
      if (lease !== undefined || voiceArchive === undefined) {
        return
      }
      const key = await request.archiveKey
      if (key !== undefined) {
        lease = await voiceArchive.claim({...key, speakerKey}, signal)
        if (lease === undefined) {
          throw new VoicePendingError()
        }
      }
    },
    release() {
      if (lease !== undefined && voiceArchive !== undefined) {
        const work = voiceArchive.release(lease).catch(() => {
          console.warn('companion_conversation_audio_release_failed')
        })
        lease = undefined
        defer?.(work)
        return work
      }
      return undefined
    },
    async save(frames: readonly NarrationFrame[]) {
      if (lease !== undefined && voiceArchive !== undefined) {
        const work = voiceArchive.save(lease, frames)
        defer?.(work.catch(() => undefined))
        await work
        lease = undefined
      }
    },
  }
}

export const openFishNarration = (
  request: LiveNarration,
  options: CompanionOptions,
): OpenLiveVoice | undefined => {
  const {defer, voiceQueue} = options
  if (!hasVoiceConfiguration(options) || voiceQueue === undefined) {
    return undefined
  }
  return async (requestSignal, publish) => {
    const signal =
      request.deadline === undefined
        ? requestSignal
        : AbortSignal.any([requestSignal, request.deadline])
    const archive = manageVoiceArchive(request, options)
    let releaseSlot: (() => void) | undefined
    let finishUsage: ReturnType<typeof trackUsage>['finish'] | undefined
    let opened = false
    let finishing = false
    try {
      signal.throwIfAborted()
      const speaker =
        request.speaker ?? (await resolveFishSpeaker(options, request.voiceProfileId, signal))
      if (speaker?.voice === undefined) {
        return undefined
      }
      await archive.claim(speaker.key, signal)
      const slot = await voiceQueue.acquire(request.userId, signal)
      if (slot === null) {
        return undefined
      }
      releaseSlot = () => releaseVoiceSlot(slot.release, defer)
      const reservation =
        slot.model === 's3-pro' && request.recordCost === undefined
          ? await reserveAccountUsage(request.userId, options.quotaStore, signal)
          : undefined
      if (typeof reservation === 'string') {
        throw new VoiceUsageBlocked(reservation)
      }
      const usage = trackUsage(reservation, defer)
      finishUsage = usage.finish
      const record = request.recordCost ?? usage.record
      signal.throwIfAborted()
      const frames: NarrationFrame[] = []
      const stream = createFishVoiceStream(
        {...speaker.voice, headers: {...speaker.voice.headers, model: slot.model}},
        request.emotions,
        signal,
        {
          onClose() {
            releaseSlot?.()
            usage.finish()
          },
          onTextSent(text) {
            record?.(voiceCost(slot.model, text))
          },
          publish(frame) {
            if (
              (request.archiveKey !== undefined || request.archiveLease !== undefined) &&
              (frame.type === 'voice' || frame.type === 'voice-timing')
            ) {
              frames.push(frame)
            }
            publish(frame)
          },
          timedVoice: request.timedVoice,
        },
      )
      opened = true
      return {
        ...stream,
        close() {
          try {
            stream.close()
          } finally {
            if (!finishing) {
              archive.release()
            }
          }
        },
        async finish(reply) {
          finishing = true
          try {
            const completed = await stream.finish(reply)
            if (completed) {
              await archive.save(frames).catch(() => {
                console.warn('companion_conversation_audio_save_failed')
              })
            }
            return completed
          } finally {
            await archive.release()
            await usage.finish()
          }
        },
      }
    } finally {
      if (!opened) {
        releaseSlot?.()
        await archive.release()
        await finishUsage?.()
      }
    }
  }
}
