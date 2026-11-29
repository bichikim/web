import {z} from 'zod'
import defaults from './defaults.json'
import {FACILITY_IDS, MODULE_IDS, PROFESSION_IDS, RESOURCE_IDS} from '../types'
import {NODE_IDS} from '../core/resource-ids'
const amount = z.number().finite().nonnegative()
const positive = z.number().finite().positive()
const count = amount.int()
const ratio = amount.max(1)
const numbers = <T extends Record<string, number>>(values: T) =>
  z
    .object(
      Object.fromEntries(Object.keys(values).map((key) => [key, amount])) as Record<
        keyof T,
        typeof amount
      >,
    )
    .strict()
const inventory = z
  .object({
    alloy: amount,
    consumables: amount,
    'energy-source': amount,
    food: amount,
    metal: amount,
    rare: amount,
  })
  .strict()
const costs = z.partialRecord(z.enum(RESOURCE_IDS), amount)
const nodes = z.partialRecord(z.enum(NODE_IDS), amount)
const conversionIds = Object.keys(defaults.conversions) as [
  keyof typeof defaults.conversions,
  ...Array<keyof typeof defaults.conversions>,
]
const moduleSchema = z
  .object({
    cost: costs,
    description: z.string(),
    name: z.string().min(1),
    personnel: count.positive().optional(),
    space: amount,
    upkeep: amount,
    work: positive,
  })
  .strict()
const facilitySchema = z
  .object({
    cost: costs,
    effects: z
      .object({
        food: amount.optional(),
        generation: amount.optional(),
        range: amount.optional(),
        research: amount.optional(),
      })
      .strict(),
    levels: z.array(positive).min(1),
    name: z.string().min(1),
    personnel: count.positive(),
    profession: z.enum(PROFESSION_IDS),
    recipe: z.enum(conversionIds).optional(),
    space: positive,
    trainingTurns: count.optional(),
    upkeep: amount,
  })
  .strict()
const causeSchema = z
  .object({
    armor: amount,
    deadline: count.positive(),
    description: z.string(),
    hull: positive,
    initialFood: amount,
    name: z.string().min(1),
  })
  .strict()
const sources = inventory.omit({alloy: true, consumables: true})
const {scale: resourceScale, ...resourceNumbers} = defaults.generation.resources
export const SETTINGS_SCHEMA = z
  .object({
    actionCosts: z
      .object({
        assist: costs,
        craft: costs,
        reclaim: costs,
        repair: costs,
        restore: costs,
        settle: costs,
        upgrade: costs,
      })
      .strict(),
    balance: numbers(defaults.balance).extend({
      armorAbsorption: ratio,
      colonyRecyclingRatio: ratio,
      cruiseDistanceScale: positive,
      habitatResearchBonus: ratio,
      influencePopulation: positive,
      initialPopulation: count.positive(),
      lifeEnergyPopulation: positive,
      lifeResourcePopulation: positive,
      moduleSectionSpace: positive,
      percent: positive,
      populationPerSpace: positive,
      recyclingRatio: ratio,
      shipHabitat: ratio,
      upgradedRecyclingRatio: ratio,
      warpCriticalChance: ratio,
      warpDropDamageChance: ratio,
      warpIncidentThreshold: ratio,
      workShortageRatio: positive,
    }),
    causes: z.object({collapse: causeSchema, flare: causeSchema, war: causeSchema}).strict(),
    commands: numbers(defaults.commands),
    conversions: z.record(
      z.enum(conversionIds),
      z.object({facility: z.string().min(1), inputs: nodes, outputs: nodes, turns: count}).strict(),
    ),
    development: z
      .object({
        basicModuleCount: count,
        energyGrowth: positive.min(1),
        facilityEnergy: amount,
        facilityWork: positive,
        materialGrowth: positive.min(1),
        maxFacilityLevel: count.positive(),
        maxRecovery: ratio,
        peoplePerBuild: count.positive(),
        sectionMetal: amount,
        supplyDivisor: positive,
        supplyGrowth: positive.min(1),
      })
      .strict(),
    facilities: z.record(z.enum(FACILITY_IDS), facilitySchema),
    generation: z
      .object({
        accessibility: z.record(
          z.enum(['rocky', 'icy', 'gas-giant', 'ice-giant']),
          z.object({'energy-source': amount, metal: amount}).strict(),
        ),
        development: z
          .object({
            developableInlandShare: ratio,
            earthSurfaceDistricts: positive,
            homeDevelopableInlandShare: ratio,
          })
          .strict(),
        exploration: z.object({chanceSpread: ratio, minimumChance: ratio}).strict(),
        habitat: z.object({ceilingFloor: ratio, ceilingRange: ratio}).strict(),
        resourceModel: numbers(defaults.generation.resourceModel).extend({
          habitatFloor: positive,
          metallicityBase: positive,
          minimumHabitat: ratio,
          referenceTemperature: positive,
        }),
        resources: numbers(resourceNumbers).extend({
          biosphereChance: ratio,
          minimumRatio: ratio,
          richProbability: ratio,
          scale: numbers(resourceScale),
        }),
        start: numbers(defaults.generation.start).extend({
          homeDevelopedShare: ratio,
          maximumPaths: count.positive(),
          minimumHabitat: ratio,
          settlers: count.positive(),
        }),
      })
      .strict(),
    initial: z
      .object({
        craft: z.object({allocation: positive, hull: positive}).strict(),
        home: z
          .object({
            crew: count,
            facilities: z.partialRecord(
              z.enum(FACILITY_IDS),
              z.object({count, level: count.positive(), staffRatio: ratio}).strict(),
            ),
            minimumSpace: count.positive(),
            sources,
            warehouse: inventory.omit({food: true}),
          })
          .strict(),
        influence: amount,
        mothership: z
          .object({
            crafts: z.object({miner: count, scout: count}).strict(),
            modules: z.record(z.enum(MODULE_IDS), count),
            priority: z
              .array(z.enum(MODULE_IDS))
              .refine((items) => new Set(items).size === items.length),
            sections: count.positive(),
          })
          .strict(),
        settlement: z
          .object({
            facilities: z.partialRecord(z.enum(FACILITY_IDS), count),
            warehouse: inventory,
          })
          .strict(),
      })
      .strict(),
    modules: z
      .record(z.enum(MODULE_IDS), moduleSchema)
      .refine((modules) => MODULE_IDS.every((id) => id === 'warp' || modules[id].space > 0)),
    mothershipBuild: z
      .object({
        cost: costs.and(z.object({alloy: amount, consumables: amount, metal: amount})),
        energyPerTurn: amount,
        required: positive,
      })
      .strict(),
    operations: numbers(defaults.operations).extend({
      craftReturnTurns: count.positive(),
      craftWork: positive,
      modulePersonnel: positive,
      professionTrainingTurns: count,
    }),
    research: z.record(
      z.enum(['cultivation', 'logistics', 'navigation', 'recycling']),
      z.object({description: z.string(), name: z.string().min(1), required: positive}).strict(),
    ),
    schemaVersion: z.literal(1),
    settlement: numbers(defaults.settlement).extend({colonyHabitat: ratio, minimumHabitat: ratio}),
  })
  .strict()
  .superRefine((settings, context) => {
    const issue = (path: readonly string[]) => context.addIssue({code: 'custom', path: [...path]})
    for (const id of FACILITY_IDS) {
      if (settings.facilities[id].levels.length < settings.development.maxFacilityLevel) {
        issue(['facilities', id, 'levels'])
      }
    }
    const {home} = settings.initial
    const assigned = Object.entries(home.facilities).reduce(
      (sum, [id, value]) =>
        sum +
        value.count *
          value.staffRatio *
          settings.facilities[id as (typeof FACILITY_IDS)[number]].personnel,
      home.crew,
    )
    if (assigned > settings.balance.initialPopulation) {
      issue(['initial', 'home', 'facilities'])
    }
    if (settings.initial.influence > settings.balance.influenceCap) {
      issue(['initial', 'influence'])
    }
    if (
      settings.generation.exploration.minimumChance + settings.generation.exploration.chanceSpread >
      1
    ) {
      issue(['generation', 'exploration'])
    }
    if (settings.settlement.minimumHabitat > settings.settlement.colonyHabitat) {
      issue(['settlement'])
    }
    for (const [id, template] of Object.entries(home.facilities)) {
      if (template.level > settings.development.maxFacilityLevel) {
        issue(['initial', 'home', 'facilities', id, 'level'])
      }
    }
    const ship = settings.initial.mothership
    const used = MODULE_IDS.reduce(
      (sum, id) => sum + ship.modules[id] * settings.modules[id].space,
      0,
    )
    if (used > ship.sections * settings.balance.moduleSectionSpace) {
      issue(['initial', 'mothership', 'modules'])
    }
    if (
      ship.crafts.scout + ship.crafts.miner >
      ship.modules.hangar * settings.balance.hangarCapacity
    ) {
      issue(['initial', 'mothership', 'crafts'])
    }
    const recycling = settings.conversions.recycle
    if ((recycling.outputs['food-source'] ?? 0) > (recycling.inputs.food ?? 0)) {
      issue(['conversions', 'recycle', 'outputs'])
    }
  })
type Immutable<T> = T extends object ? {readonly [K in keyof T]: Immutable<T[K]>} : T
export type GameSettings = Immutable<z.infer<typeof SETTINGS_SCHEMA>>
