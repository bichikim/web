import {z} from 'zod'
import {dailyLimit, userLimit} from '../../companion/usage-settings.js'
import {findVerifiedCompanionUser, requireAdmin} from './auth.js'
import {HTTP, json, readJson} from './http.js'
import type {CompanionOptions} from './types.js'

const MAXIMUM_EMAIL_LENGTH = 254
const email = z.string().trim().toLowerCase().pipe(z.email().max(MAXIMUM_EMAIL_LENGTH))
const usageAction = z.discriminatedUnion('action', [
  z.strictObject({action: z.literal('default'), limit: dailyLimit}),
  z.strictObject({action: z.literal('lookup'), email}),
  z.strictObject({action: z.literal('user'), email, limit: userLimit.nullable()}),
])
const MAXIMUM_USAGE_BYTES = 4096

export const handleAdminUsage = async (request: Request, options: CompanionOptions) => {
  const account = await requireAdmin(request, options)
  if (account instanceof Response) {
    return account
  }
  const {quotaStore} = options
  if (quotaStore === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  if (request.method === 'GET') {
    const {defaultLimit} = await quotaStore.read(null, request.signal)
    return json({account: null, defaultLimit})
  }
  const input = usageAction.safeParse(await readJson(request, MAXIMUM_USAGE_BYTES))
  if (!input.success) {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  const {data} = input
  if (data.action === 'default') {
    await quotaStore.saveDefault(data.limit, request.signal)
    return json({account: null, defaultLimit: data.limit})
  }
  const target = await findVerifiedCompanionUser(request, options, data.email)
  if (target instanceof Response) {
    return target
  }
  if (data.action === 'user') {
    await quotaStore.saveUser(target.id, data.limit, request.signal)
  }
  const {defaultLimit, override, used} = await quotaStore.read(target.id, request.signal)
  return json({account: {email: target.email, override, used}, defaultLimit})
}
