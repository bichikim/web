import {fromMarkdown} from 'mdast-util-from-markdown'

interface TextNode {
  readonly type: string
  readonly value?: string
  readonly children?: readonly TextNode[]
}
const BLOCKS = new Set(['paragraph', 'heading', 'blockquote'])
const OMITTED = new Set(['code', 'html', 'image', 'imageReference', 'definition'])
const readChildren = (nodes: readonly TextNode[]): string => {
  let codeDepth = 0
  return nodes
    .map((node) => {
      const tag = node.value ?? ''
      if (node.type === 'html' && /^<\/?(?:code|pre)(?:\s|>)/iu.test(tag)) {
        codeDepth = tag.startsWith('</') ? Math.max(0, codeDepth - 1) : codeDepth + 1
        return ''
      }
      return codeDepth === 0 ? readNode(node) : ''
    })
    .join('')
}
const readNode = (node: TextNode): string => {
  if (OMITTED.has(node.type)) {
    return ''
  }
  if (node.type === 'text' || node.type === 'inlineCode') {
    return node.value ?? ''
  }
  if (node.type === 'break') {
    return '\n'
  }
  const text = readChildren(node.children ?? [])
  if (node.type === 'listItem') {
    return `\n\n${text.trim()}\n\n`
  }
  return BLOCKS.has(node.type) ? `${text}\n` : text
}

/** Returns speakable prose with list boundaries and inline code contents, excluding code blocks, markup and link destinations. */
export const spokenText = (markdown: string): string =>
  readNode(fromMarkdown(markdown))
    .split(/\n{2,}/u)
    .map((part) => part.replace(/\s+/gu, ' ').trim())
    .filter((part) => part.length > 0)
    .join('\n\n')
