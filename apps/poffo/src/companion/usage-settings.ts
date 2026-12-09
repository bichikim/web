import {z} from 'zod'

export const DEFAULT_DAILY_LIMIT = 100
export const MAXIMUM_DAILY_LIMIT = 1000
export const USAGE_PAGE_SIZE = 20
export const MAXIMUM_USAGE_SEARCH_LENGTH = 254
export const dailyLimit = z.number().int().min(0).max(MAXIMUM_DAILY_LIMIT)
export const userLimit = z.union([dailyLimit, z.literal('unlimited')])
export const usageAccount = z.object({
  email: z.email(),
  override: userLimit.nullable(),
  used: z.number().int().nonnegative(),
})
export const usageSettings = z.object({account: usageAccount.nullable(), defaultLimit: dailyLimit})
export const usagePage = z.object({
  accounts: z.array(usageAccount).max(USAGE_PAGE_SIZE),
  defaultLimit: dailyLimit,
  total: z.int().nonnegative(),
})

export type UsageAccount = z.infer<typeof usageAccount>
export type UsagePage = z.infer<typeof usagePage>
export type UserLimit = z.infer<typeof userLimit>
