import {parseEncyclopediaDocument} from './parse-encyclopedia-document'
const TOPIC_IDS = [
  'overview',
  'fear-of-extinction',
  'ecological-collapse',
  'stellar-flare',
] as const
export type EffectTopicId = (typeof TOPIC_IDS)[number]
const sources = import.meta.glob<string>('../content/encyclopedia/effects/*.md', {
  eager: true,
  import: 'default',
  query: '?raw',
})
export const EFFECT_TOPICS = TOPIC_IDS.map((id) => {
  const source = sources[`../content/encyclopedia/effects/${id}.md`]
  if (source === undefined) {
    throw new Error(`백과사전 문서가 없습니다: ${id}.md`)
  }
  return {...parseEncyclopediaDocument(source), id}
})
