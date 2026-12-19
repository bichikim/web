import {requireAdmin, sendClaimedCode} from './auth.js'
import {cronAuthorized} from './cron-authorized.js'
import {HTTP, json} from './http.js'
import type {CompanionOptions} from './types.js'

const BATCH_SIZE = 4

export const drainOtpDelivery = async (
  request: Request,
  options: CompanionOptions,
): Promise<Response> => {
  if (!cronAuthorized(request, options.env.CRON_SECRET)) {
    return json({error: 'unauthorized'}, HTTP.UNAUTHORIZED)
  }
  const {otpDispatch} = options
  if (otpDispatch === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  for (let count = 0; count < BATCH_SIZE; count += 1) {
    request.signal.throwIfAborted()
    // Each dispatch finishes before this worker takes the next waiting entry.
    // eslint-disable-next-line no-await-in-loop
    const claim = await otpDispatch.claim()
    if (claim.kind !== 'dispatch') {
      return json({processed: count})
    }
    // eslint-disable-next-line no-await-in-loop
    const response = await sendClaimedCode(claim, options, otpDispatch, request.signal)
    if (response.status !== HTTP.NO_CONTENT) {
      return json({processed: count + 1})
    }
  }
  return json({processed: BATCH_SIZE})
}

export const handleAdminOtpDelivery = async (
  request: Request,
  options: CompanionOptions,
): Promise<Response> => {
  const admin = await requireAdmin(request, options)
  if (admin instanceof Response) {
    return admin
  }
  const {otpDispatch} = options
  return otpDispatch === undefined
    ? json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
    : json(await otpDispatch.stats())
}
