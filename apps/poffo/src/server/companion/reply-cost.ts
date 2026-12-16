// oxlint-disable eslint-js/camelcase -- Upstream provider usage fields.
import {z} from 'zod'
import type {CompanionModel} from '../../companion/model-settings.js'
import {PO_PER_USD, SUBUNITS_PER_PO} from '../../companion/usage-settings.js'

const TOKENS_PER_PRICE_UNIT = 1_000_000
const LUNA_STANDARD_CONTEXT = 272_000
const LUNA_RATES = {
  long: {cached: 0.02, extendedWrite: 0.5, input: 0.2, output: 0.75, write: 0.25},
  standard: {cached: 0.01, extendedWrite: 0.25, input: 0.1, output: 0.5, write: 0.125},
} as const
const tokenCount = z.int().nonnegative()
const lunaUsage = z.object({
  model: z.string().optional(),
  usage: z.object({
    input_tokens: tokenCount,
    input_tokens_details: z
      .object({
        cache_write_tokens: tokenCount.optional(),
        cache_write_tokens_details: z.object({ttl_12h_tokens: tokenCount.optional()}).optional(),
        cached_tokens: tokenCount.optional(),
      })
      .optional(),
    output_tokens: tokenCount,
  }),
})
const routerUsage = z.object({usage: z.object({cost: z.number().nonnegative()})})
const isLuna = (model: string) => /^gpt-6-luna(?:-\d{4}-\d{2}-\d{2})?$/u.test(model)

export const canMeterReply = ({model, provider}: CompanionModel) =>
  provider === 'openrouter' || isLuna(model)

const readLunaCost = (requested: string, payload: unknown) => {
  const reply = lunaUsage.safeParse(payload).data
  if (reply === undefined || !isLuna(reply.model ?? requested)) {
    return undefined
  }
  const {input_tokens: input, input_tokens_details: details, output_tokens: output} = reply.usage
  const reads = details?.cached_tokens ?? 0
  const writes = details?.cache_write_tokens ?? 0
  const extended = details?.cache_write_tokens_details?.ttl_12h_tokens ?? 0
  const uncached = input - reads - writes
  if (uncached < 0 || extended > writes) {
    return undefined
  }
  const rates = input > LUNA_STANDARD_CONTEXT ? LUNA_RATES.long : LUNA_RATES.standard
  const inputCost =
    uncached * rates.input +
    reads * rates.cached +
    (writes - extended) * rates.write +
    extended * rates.extendedWrite
  return (inputCost + output * rates.output) / TOKENS_PER_PRICE_UNIT
}

export const readReplyCost = ({model, provider}: CompanionModel, payload: unknown) => {
  const dollars =
    provider === 'openai'
      ? readLunaCost(model, payload)
      : routerUsage.safeParse(payload).data?.usage.cost
  return dollars === undefined ? undefined : Math.round(dollars * PO_PER_USD * SUBUNITS_PER_PO)
}
