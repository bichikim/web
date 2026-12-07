import {z} from 'zod'

export const DEFAULT_DAILY_LIMIT = 100
export const MAXIMUM_DAILY_LIMIT = 1000
export const dailyLimit = z.number().int().min(0).max(MAXIMUM_DAILY_LIMIT)
export const userLimit = z.union([dailyLimit, z.literal('unlimited')])
export const usageAccount = z.object({
  email: z.email(),
  override: userLimit.nullable(),
  used: z.number().int().nonnegative(),
})
export const usageSettings = z.object({account: usageAccount.nullable(), defaultLimit: dailyLimit})

export type UsageAccount = z.infer<typeof usageAccount>
export type UsageSettings = z.infer<typeof usageSettings>
export type UserLimit = z.infer<typeof userLimit>
