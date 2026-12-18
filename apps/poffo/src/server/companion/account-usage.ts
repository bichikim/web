import {HTTP, json} from './http.js'
import type {CompanionOptions, SettleCompanionUsage} from './types.js'

type UsageBlock = 'po_exhausted' | 'reply_in_progress'

export const reserveAccountUsage = async (
  userId: string,
  store: CompanionOptions['quotaStore'],
  signal: AbortSignal,
  mode?: 'summary',
): Promise<SettleCompanionUsage | UsageBlock | undefined> => {
  if (store === undefined) {
    return undefined
  }
  const settle = await (mode === 'summary'
    ? store.reserve(userId, signal, mode)
    : store.reserve(userId, signal))
  if (settle !== null) {
    return settle
  }
  const {defaultLimit, override, used} = await store.read(userId, signal)
  const limit = override ?? defaultLimit
  return limit !== 'unlimited' && used >= limit ? 'po_exhausted' : 'reply_in_progress'
}

export const blockedUsageResponse = (error: UsageBlock) => json({error}, HTTP.TOO_MANY_REQUESTS)

export class VoiceUsageBlocked extends Error {
  constructor(readonly reason: UsageBlock) {
    super(reason)
  }
}

export const trackUsage = (
  settle: SettleCompanionUsage | undefined,
  defer: CompanionOptions['defer'],
) => {
  if (settle === undefined) {
    return {finish: () => undefined}
  }
  let spent = 0
  let cancelled: true | undefined
  const total = Promise.withResolvers<{spent: number; cancelled: true | undefined}>()
  const settlement = total.promise
    .then(({cancelled, spent}) => (cancelled ? settle(spent, cancelled) : settle(spent)))
    .catch((cause: unknown) => {
      console.warn('companion_usage_settlement_failed', {
        spent,
        type: cause instanceof Error ? cause.name : 'unknown',
      })
    })
  defer?.(settlement)
  return {
    finish() {
      total.resolve({cancelled, spent})
      return settlement
    },
    record(cost: number) {
      spent += cost
    },
    recordCancellation() {
      cancelled = true
    },
  }
}
