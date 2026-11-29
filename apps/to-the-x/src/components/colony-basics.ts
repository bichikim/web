import {type EncyclopediaDocument, parseEncyclopediaDocument} from './parse-encyclopedia-document'
const TOPIC_IDS = [
  'journey',
  'turns',
  'defeat',
  'population',
  'crew',
  'researcher',
  'worker',
  'habitat',
  'resources',
  'resource-state',
  'generated-resources',
  'mining-resources',
  'natural-resources',
  'metal-ore',
  'metal',
  'alloy',
  'food-source',
  'food',
  'consumables',
  'rare-resources',
  'natural-production',
  'exhaustible-natural-production',
  'production',
  'recycling',
  'structures',
  'facility-workforce',
  'supply',
  'energy-source',
  'energy',
] as const
export type ColonyTopicId = (typeof TOPIC_IDS)[number]
export interface ColonyTopic extends EncyclopediaDocument {
  readonly id: ColonyTopicId
}
const sources = import.meta.glob<string>('../content/encyclopedia/colony/*.md', {
  eager: true,
  import: 'default',
  query: '?raw',
})
export const COLONY_TOPICS: readonly ColonyTopic[] = TOPIC_IDS.map((id) => {
  const source = sources[`../content/encyclopedia/colony/${id}.md`]
  if (source === undefined) {
    throw new Error(`백과사전 문서가 없습니다: ${id}.md`)
  }
  return {...parseEncyclopediaDocument(source), id}
})
