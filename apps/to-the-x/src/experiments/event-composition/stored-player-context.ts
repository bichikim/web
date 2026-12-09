import {z} from 'zod'
import {CONTEXT_SCALE, normalizeContextScore} from '../../game/events/context-score'
import {
  DEFAULT_PLAYER,
  EVENT_TASKS,
  MAXIMUM_DECISIONS,
  type PlayerContext,
  playerContextSchema,
} from '../../game/events/player-context'

const VERSION = 2
const AMOUNT_RANGE = {maximum: 500, minimum: 0}
const PERCENT_RANGE = {maximum: 100, minimum: 0}
const RESEARCH_RANGE = {maximum: 5, minimum: 0}
const legacyNumber = (maximum: number) => z.number().int().min(0).max(maximum)
const legacyAmount = legacyNumber(AMOUNT_RANGE.maximum)
const legacyPercent = legacyNumber(PERCENT_RANGE.maximum)
const legacyResearch = legacyNumber(RESEARCH_RANGE.maximum)
const discardNotes = <Current extends {notes?: unknown}>({notes: _notes, ...current}: Current) =>
  current
const storedCurrent = playerContextSchema.shape.current
  .extend({notes: z.unknown().optional()})
  .transform(discardNotes)
const legacySchema = playerContextSchema.omit({scale: true}).extend({
  current: playerContextSchema.shape.current
    .extend({
      energy: legacyAmount,
      facility: legacyPercent,
      food: legacyAmount,
      notes: z.unknown().optional(),
      personnel: legacyAmount,
      research: z.partialRecord(z.enum(EVENT_TASKS), legacyResearch),
    })
    .transform(discardNotes),
  decisions: z
    .array(
      playerContextSchema.shape.decisions.unwrap().element.extend({
        conditions: z
          .strictObject({
            energy: legacyAmount,
            food: legacyAmount,
            researchLevel: legacyResearch,
            risk: legacyPercent,
          })
          .optional(),
        importance: legacyPercent,
      }),
    )
    .max(MAXIMUM_DECISIONS)
    .refine((entries) => new Set(entries.map((entry) => entry.id)).size === entries.length),
  traits: z.strictObject({
    care: legacyPercent,
    conservation: legacyPercent,
    curiosity: legacyPercent,
    risk: legacyPercent,
  }),
})
const storedSchema = z.strictObject({
  player: playerContextSchema.extend({current: storedCurrent}),
  version: z.literal(VERSION),
})
const migrateContext = (legacy: z.infer<typeof legacySchema>): PlayerContext => ({
  ...legacy,
  current: {
    ...legacy.current,
    energy: normalizeContextScore(legacy.current.energy, AMOUNT_RANGE),
    facility: normalizeContextScore(legacy.current.facility, PERCENT_RANGE),
    food: normalizeContextScore(legacy.current.food, AMOUNT_RANGE),
    personnel: normalizeContextScore(legacy.current.personnel, AMOUNT_RANGE),
    research: Object.fromEntries(
      EVENT_TASKS.filter((task) => legacy.current.research[task] !== undefined).map((task) => [
        task,
        normalizeContextScore(legacy.current.research[task]!, RESEARCH_RANGE),
      ]),
    ),
  },
  decisions: legacy.decisions.map((decision) => ({
    ...decision,
    conditions:
      decision.conditions === undefined
        ? undefined
        : {
            energy: normalizeContextScore(decision.conditions.energy, AMOUNT_RANGE),
            food: normalizeContextScore(decision.conditions.food, AMOUNT_RANGE),
            researchLevel: normalizeContextScore(decision.conditions.researchLevel, RESEARCH_RANGE),
            risk: normalizeContextScore(decision.conditions.risk, PERCENT_RANGE),
          },
    importance: normalizeContextScore(decision.importance, PERCENT_RANGE),
  })),
  scale: CONTEXT_SCALE,
  traits: {
    care: normalizeContextScore(legacy.traits.care, PERCENT_RANGE),
    conservation: normalizeContextScore(legacy.traits.conservation, PERCENT_RANGE),
    curiosity: normalizeContextScore(legacy.traits.curiosity, PERCENT_RANGE),
    risk: normalizeContextScore(legacy.traits.risk, PERCENT_RANGE),
  },
})
export const readPlayerContext = (stored: string | null | undefined): PlayerContext => {
  if (stored === null || stored === undefined) {
    return DEFAULT_PLAYER
  }
  try {
    const value: unknown = JSON.parse(stored)
    const current = storedSchema.safeParse(value)
    if (current.success) {
      return current.data.player
    }
    const legacy = legacySchema.safeParse(value)
    return legacy.success ? migrateContext(legacy.data) : DEFAULT_PLAYER
  } catch {
    return DEFAULT_PLAYER
  }
}
export const storePlayerContext = (player: PlayerContext) =>
  JSON.stringify({player, version: VERSION})
