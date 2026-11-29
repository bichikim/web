import {parseEncyclopediaDocument} from './parse-encyclopedia-document'
import type {FacilityId} from '../game/types'
import type {Nodes} from 'mdast'
const sources = import.meta.glob<string>('../content/encyclopedia/facilities/*.md', {
  eager: true,
  import: 'default',
  query: '?raw',
})
export const facilityNotes = (
  kind: FacilityId,
): {readonly nodes: readonly Nodes[]; readonly source: string} | null => {
  const source = `facilities/${kind}.md`
  const raw = sources[`../content/encyclopedia/${source}`]
  if (raw === undefined) {
    return null
  }
  const document = parseEncyclopediaDocument(raw)
  return {
    nodes: [
      ...(document.summary === null ? [] : [document.summary]),
      ...document.intro,
      ...document.sections.flatMap((section) => [section.heading, ...section.blocks]),
    ],
    source,
  }
}
