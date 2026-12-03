import {fromMarkdown} from 'mdast-util-from-markdown'
import type {Heading, Nodes, Paragraph, RootContent} from 'mdast'
export interface EncyclopediaSection {
  readonly heading: Heading
  readonly blocks: readonly RootContent[]
}
export interface EncyclopediaDocument {
  readonly title: string
  readonly summary: Paragraph | null
  readonly intro: readonly RootContent[]
  readonly sections: readonly EncyclopediaSection[]
}
const textContent = (node: Nodes): string => {
  if ('value' in node) {
    return node.value
  }
  return 'children' in node ? node.children.map(textContent).join('') : ''
}
/** Reads one top-level title, an optional summary and sections introduced by level-two headings. */
export const parseEncyclopediaDocument = (source: string): EncyclopediaDocument => {
  const [title, ...body] = fromMarkdown(source).children
  if (title?.type !== 'heading' || title.depth !== 1 || textContent(title).trim() === '') {
    throw new Error('백과사전 문서는 첫 줄에 제목(#)이 필요합니다.')
  }
  if (body.some((node) => node.type === 'heading' && node.depth === 1)) {
    throw new Error('백과사전 문서에는 최상위 제목(#)을 하나만 작성합니다.')
  }
  const summary = body[0]?.type === 'paragraph' ? body[0] : null
  const content = summary === null ? body : body.slice(1)
  const headings = content.flatMap((node, index) =>
    node.type === 'heading' && node.depth === 2 ? [{heading: node, index}] : [],
  )
  return {
    intro: content.slice(0, headings[0]?.index ?? content.length),
    sections: headings.map((entry, index) => ({
      blocks: content.slice(entry.index + 1, headings[index + 1]?.index ?? content.length),
      heading: entry.heading,
    })),
    summary,
    title: textContent(title),
  }
}
