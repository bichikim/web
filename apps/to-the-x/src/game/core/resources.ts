import {SETTINGS} from '../settings/current'
import type {ResourceNode} from './resource-ids'
export {NODE_IDS, type ResourceNode} from './resource-ids'
export type ResourceAmounts = Readonly<Partial<Record<ResourceNode, number>>>
export interface ResourceDefinition {
  readonly name: string
  readonly stage: 'source' | 'processed' | 'pending'
  readonly origin: 'mineral' | 'natural' | 'manufactured' | 'population' | 'flow' | 'pending'
  readonly enabled: boolean
  readonly topic: string
}
export const RESOURCES: Readonly<Record<ResourceNode, ResourceDefinition>> = {
  alloy: {enabled: true, name: '합금', origin: 'manufactured', stage: 'processed', topic: 'alloy'},
  consumables: {
    enabled: true,
    name: '소모품',
    origin: 'manufactured',
    stage: 'processed',
    topic: 'consumables',
  },
  crew: {enabled: true, name: '승무원', origin: 'population', stage: 'processed', topic: 'crew'},
  energy: {
    enabled: true,
    name: '에너지',
    origin: 'manufactured',
    stage: 'processed',
    topic: 'energy',
  },
  'energy-source': {
    enabled: true,
    name: '에너지원',
    origin: 'mineral',
    stage: 'source',
    topic: 'energy-source',
  },
  food: {enabled: true, name: '식량', origin: 'natural', stage: 'processed', topic: 'food'},
  'food-source': {
    enabled: true,
    name: '식량원',
    origin: 'natural',
    stage: 'source',
    topic: 'food-source',
  },
  metal: {enabled: true, name: '금속', origin: 'mineral', stage: 'processed', topic: 'metal'},
  'metal-ore': {
    enabled: true,
    name: '금속 광물',
    origin: 'mineral',
    stage: 'source',
    topic: 'metal-ore',
  },
  population: {
    enabled: true,
    name: '인구',
    origin: 'population',
    stage: 'source',
    topic: 'population',
  },
  rare: {
    enabled: false,
    name: '희귀 재료',
    origin: 'pending',
    stage: 'pending',
    topic: 'rare-resources',
  },
  researcher: {
    enabled: true,
    name: '연구원',
    origin: 'population',
    stage: 'processed',
    topic: 'researcher',
  },
  starlight: {
    enabled: true,
    name: '항성광',
    origin: 'flow',
    stage: 'source',
    topic: 'energy-source',
  },
  worker: {
    enabled: true,
    name: '작업자',
    origin: 'population',
    stage: 'processed',
    topic: 'worker',
  },
}
export interface Conversion {
  readonly inputs: ResourceAmounts
  readonly outputs: ResourceAmounts
  readonly facility: string
  readonly turns: number
}
export const CONVERSIONS = SETTINGS.conversions
export type ConversionId = keyof typeof CONVERSIONS
export const PROFESSIONS = ['crew', 'worker', 'researcher'] as const
/** Training never creates population; it changes one person's resource node. */
export const trainingConversion = (
  source: 'population' | (typeof PROFESSIONS)[number],
  target: (typeof PROFESSIONS)[number],
): Conversion => ({
  facility: 'academy',
  inputs: {[source]: 1},
  outputs: {[target]: 1},
  turns: source === target ? 0 : SETTINGS.operations.professionTrainingTurns,
})
