import {BALANCE} from './balance'
const MAX_IDENTIFIER_LENGTH = 200
const MAX_CRAFTS = 100
import {z} from 'zod'
import {MODULES, RESEARCH} from './catalog'
import {FACILITY_IDS, PROFESSION_IDS, RESOURCE_IDS, SOURCE_IDS} from './types'
const id = z.string().min(1).max(MAX_IDENTIFIER_LENGTH)
const amount = z.number().finite().int().positive().max(BALANCE.maxOrderAmount)
const profession = z.enum(PROFESSION_IDS)
const source = z.enum(['population', ...PROFESSION_IDS])
const module = z.enum(Object.keys(MODULES) as [keyof typeof MODULES, ...(keyof typeof MODULES)[]])
const research = z.enum(
  Object.keys(RESEARCH) as [keyof typeof RESEARCH, ...(keyof typeof RESEARCH)[]],
)
/** The shared transport boundary for UI, saved replays and a future authoritative server. */
const actionSchema = z.discriminatedUnion('type', [
  z.object({choice: id, event: id, type: z.literal('respond-exploration')}),
  z.object({
    action: z.enum(['pause', 'resume', 'abandon']),
    task: id,
    type: z.literal('task-control'),
  }),
  z.object({
    fromShip: z.literal(true).optional(),
    planet: id.optional(),
    type: z.literal('mothership'),
  }),
  z.object({amount, source, target: profession, type: z.literal('train')}),
  z.object({enabled: z.boolean(), module, type: z.literal('toggle-module')}),
  z.object({module, type: z.literal('dismantle-module')}),
  z.object({
    amount,
    direction: z.enum(['to-ship', 'to-base']),
    planet: id,
    resource: z.enum([...RESOURCE_IDS, 'population']),
    type: z.literal('transfer'),
  }),
  z.object({
    module: z.enum([...module.options, 'section']),
    slot: z.number().int().nonnegative().optional(),
    type: z.literal('module'),
  }),
  z.object({amount, target: id, type: z.literal('route')}),
  z.object({target: id, type: z.literal('analyze')}),
  z.object({force: z.boolean(), target: id, type: z.literal('warp')}),
  z.object({amount, planet: id, type: z.literal('move')}),
  z.object({
    allocation: amount.max(BALANCE.vesselEnergy).optional(),
    crafts: z.array(id).min(1).max(MAX_CRAFTS),
    job: z.enum([...SOURCE_IDS, 'survey']),
    partial: z.boolean(),
    planet: id,
    sustainable: z.boolean(),
    type: z.literal('send'),
  }),
  z.object({craft: id, type: z.literal('return')}),
  z.object({craft: id, type: z.literal('abandon')}),
  z.object({research, type: z.literal('research')}),
  z.object({planet: id, population: amount, type: z.literal('settle')}),
  z.object({facility: z.enum(FACILITY_IDS), planet: id, type: z.literal('facility')}),
  z.object({planet: id, type: z.literal('station')}),
  z.object({
    action: z.enum(['upgrade', 'enable', 'disable', 'demolish']),
    building: id,
    planet: id,
    type: z.literal('manage-facility'),
  }),
  z.object({planet: id, type: z.literal('reclaim')}),
  z.object({planet: id, type: z.literal('restore')}),
  z.object({type: z.literal('repair')}),
  z.object({planet: id.optional(), role: z.enum(['scout', 'miner']), type: z.literal('craft')}),
  z.object({choice: z.enum(['assist', 'leave', 'study', 'engage']), type: z.literal('respond')}),
  z.object({module, type: z.literal('priority')}),
  z.object({policy: z.enum(['maintain', 'grow']), type: z.literal('birth')}),
])

export const commandSchema = actionSchema.and(z.object({ship: id.optional()}))
