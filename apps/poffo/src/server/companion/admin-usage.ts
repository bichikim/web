import {z} from 'zod'
import {
  dailyLimit,
  MAXIMUM_USAGE_SEARCH_LENGTH,
  USAGE_PAGE_SIZE,
  userLimit,
} from '../../companion/usage-settings.js'
import {findVerifiedCompanionUser, requireAdmin} from './auth.js'
import {HTTP, json, readJson} from './http.js'
import type {CompanionOptions} from './types.js'

const email = z.string().trim().toLowerCase().pipe(z.email().max(MAXIMUM_USAGE_SEARCH_LENGTH))
const usageQuery = z.object({
  page: z.coerce
    .number()
    .int()
    .positive()
    .max(Math.floor(Number.MAX_SAFE_INTEGER / USAGE_PAGE_SIZE)),
  search: z.string().trim().toLowerCase().max(MAXIMUM_USAGE_SEARCH_LENGTH),
})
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
    const {searchParams} = new URL(request.url)
    if (searchParams.has('page') || searchParams.has('q')) {
      const query = usageQuery.safeParse({
        page: searchParams.get('page') ?? '1',
        search: searchParams.get('q') ?? '',
      })
      if (!query.success) {
        return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
      }
      const {page, search} = query.data
      const result = await quotaStore.list(
        {offset: (page - 1) * USAGE_PAGE_SIZE, search},
        request.signal,
      )
      return json(result)
    }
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
