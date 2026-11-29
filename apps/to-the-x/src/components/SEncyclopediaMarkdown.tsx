import {encyclopediaImage} from './encyclopedia-image'
import {conversionGraph} from '../game/core/conversion-graph'
import {NODE_IDS, type ResourceNode, RESOURCES} from '../game/core/resources'
import {createMemo, For} from 'solid-js'
import {Dynamic, type JSX} from '@solidjs/web'
import type {Code, Image, Link, List, Nodes} from 'mdast'
import {resolveEncyclopediaLink} from './encyclopedia-link'
import {SMermaid} from './mermaid'
import {SEventArtifactList} from './SEventArtifactList'
const MAX_HEADING_LEVEL = 6
export interface SEncyclopediaMarkdownProps {
  readonly nodes?: readonly Nodes[]
  readonly source?: string
}
const children = (node: Nodes, source: string): JSX.Element =>
  'children' in node ? <SEncyclopediaMarkdown nodes={node.children} source={source} /> : null
const renderLink = (node: Link, source: string): JSX.Element => {
  const href = resolveEncyclopediaLink({source, url: node.url})
  return (
    <Dynamic
      component={href === null ? 'span' : 'a'}
      href={href ?? undefined}
      title={node.title ?? undefined}
      class={{
        'text-signal underline decoration-line hover:decoration-signal': href !== null,
      }}
    >
      {children(node, source)}
    </Dynamic>
  )
}
const renderList = (node: List, source: string): JSX.Element => {
  return (
    <Dynamic
      component={node.ordered ? 'ol' : 'ul'}
      start={node.ordered ? (node.start ?? 1) : undefined}
      class={['m-0 pl-5', {'list-decimal': node.ordered === true, 'list-disc': !node.ordered}]}
    >
      {children(node, source)}
    </Dynamic>
  )
}
const renderCode = (node: Code, source: string): JSX.Element => {
  if (node.lang === 'event-artifacts') {
    return <SEventArtifactList />
  }
  if (node.lang === 'conversion-graph' && NODE_IDS.includes(node.value.trim() as ResourceNode)) {
    return (
      <SMermaid definition={conversionGraph(node.value.trim() as ResourceNode)} source={source} />
    )
  }
  if (node.lang === 'resource-list') {
    return (
      <ul class="m-0 list-disc pl-5">
        <For each={NODE_IDS.filter((id) => RESOURCES[id].enabled)}>
          {(id) => (
            <li>
              <a
                class="text-signal underline decoration-line hover:decoration-signal"
                href={`#/encyclopedia/colony/${RESOURCES[id].topic}`}
              >
                {RESOURCES[id].name}
              </a>
            </li>
          )}
        </For>
      </ul>
    )
  }
  if (node.lang === 'mermaid') {
    return <SMermaid definition={node.value} source={source} />
  }
  return (
    <pre class="m-0 min-w-0 whitespace-pre-wrap break-words border border-line p-2 text-xs">
      <code>{node.value}</code>
    </pre>
  )
}
const renderImage = (node: Image, source: string): JSX.Element => {
  const src = encyclopediaImage(source, node.url)
  return src === undefined ? (
    (node.alt ?? '')
  ) : (
    <img
      src={src}
      alt={node.alt ?? ''}
      class="block h-30 w-30 max-w-full object-contain"
      loading="lazy"
    />
  )
}
const renderNode = (node: Nodes, source: string): JSX.Element => {
  switch (node.type) {
    case 'text':
      return node.value
    case 'paragraph':
      return <p class="m-0 min-w-0 mt-1 first:mt-0">{children(node, source)}</p>
    case 'heading':
      return (
        <Dynamic
          component={`h${Math.min(MAX_HEADING_LEVEL, node.depth + 1)}`}
          class="m-0 font-medium"
        >
          {children(node, source)}
        </Dynamic>
      )
    case 'link':
      return renderLink(node, source)
    case 'strong':
      return <strong class="font-semibold">{children(node, source)}</strong>
    case 'emphasis':
      return <em>{children(node, source)}</em>
    case 'delete':
      return <del>{children(node, source)}</del>
    case 'inlineCode':
      return <code class="bg-panel px-1 font-mono">{node.value}</code>
    case 'code':
      return renderCode(node, source)
    case 'list':
      return renderList(node, source)
    case 'listItem':
      return <li>{children(node, source)}</li>
    case 'blockquote':
      return (
        <blockquote class="m-0 border-l-2 border-line pl-2 text-muted">
          {children(node, source)}
        </blockquote>
      )
    case 'break':
      return <br />
    case 'thematicBreak':
      return <hr class="m-0 border-t border-line" />
    case 'image':
      return renderImage(node, source)
    case 'imageReference':
      return node.alt ?? ''
    case 'definition':
      return null
    case 'html':
      return node.value
    default:
      return children(node, source)
  }
}
/** Renders Markdown nodes through Solid elements; relative links use the source document's path. */
export const SEncyclopediaMarkdown = (props: SEncyclopediaMarkdownProps) => {
  const entries = createMemo(() => {
    const source = props.source ?? 'colony/index.md'
    return (props.nodes ?? []).map((node) => ({node, source}))
  })
  return <For each={entries()}>{({node, source}) => renderNode(node, source)}</For>
}
