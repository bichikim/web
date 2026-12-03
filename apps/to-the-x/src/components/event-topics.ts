import {parseEncyclopediaDocument} from './parse-encyclopedia-document'
const TOPIC_IDS = [
  'overview',
  'elements',
  'tasks',
  'progress',
  'locations',
  'presets',
  'outcomes',
  'randomness',
  'composition',
  'narration',
  'artifacts',
  'reading',
  'examples',
] as const
export type EventTopicId = (typeof TOPIC_IDS)[number]
const sources = import.meta.glob<string>('../content/encyclopedia/events/*.md', {
  eager: true,
  import: 'default',
  query: '?raw',
})
export const EVENT_TOPICS = TOPIC_IDS.map((id) => {
  const source = sources[`../content/encyclopedia/events/${id}.md`]
  if (source === undefined) {
    throw new Error(`백과사전 문서가 없습니다: ${id}.md`)
  }
  return {...parseEncyclopediaDocument(source), id}
})
