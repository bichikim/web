import {z} from 'zod'

export const DEFAULT_DAILY_LIMIT = 5000
export const MAXIMUM_DAILY_LIMIT = 50_000
export const PO_PER_USD = 10_000
export const SUBUNITS_PER_PO = 1_000_000
const PO_DECIMAL_PLACES = 2
export const SUBUNITS_PER_HUNDREDTH_PO = 10_000
export const USAGE_PAGE_SIZE = 20
export const MAXIMUM_USAGE_SEARCH_LENGTH = 254
export const dailyLimit = z.number().int().min(0).max(MAXIMUM_DAILY_LIMIT)
export const userLimit = z.union([dailyLimit, z.literal('unlimited')])
export const usageAccount = z.object({
  email: z.email(),
  override: userLimit.nullable(),
  used: z.number().nonnegative(),
})
export const usageSettings = z.object({account: usageAccount.nullable(), defaultLimit: dailyLimit})
export const usagePage = z.object({
  accounts: z.array(usageAccount).max(USAGE_PAGE_SIZE),
  defaultLimit: dailyLimit,
  total: z.int().nonnegative(),
})

export const billablePoSubunits = (total: number): number =>
  total - (total % SUBUNITS_PER_HUNDREDTH_PO)

const poFormatter = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: PO_DECIMAL_PLACES,
  minimumFractionDigits: PO_DECIMAL_PLACES,
})
export const formatPo = (amount: number): string => `${poFormatter.format(amount)} PO`

export type UsageAccount = z.infer<typeof usageAccount>
export type UsagePage = z.infer<typeof usagePage>
export type UserLimit = z.infer<typeof userLimit>
