import {formatText} from '../text'
import {type Accessor, For, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import type {Code, List, Nodes} from 'mdast'
import {SSpeechTable} from './SSpeechTable'

const children = (node: Nodes, trailing?: Accessor<JSX.Element>): JSX.Element => {
  if (!('children' in node)) {
    return trailing?.()
  }
  const last = node.children.findLast(
    (child) =>
      child.type !== 'definition' &&
      child.type !== 'footnoteDefinition' &&
      child.type !== 'thematicBreak',
  )
  return (
    <For each={node.children}>
      {(child) => renderNode(child, child === last ? trailing : undefined)}
    </For>
  )
}

const SSpeechCode = (props: {readonly node: Code; readonly trailing?: JSX.Element}) => (
  <pre
    role="region"
    aria-label={
      props.node.lang ? formatText('{value0} 코드', {value0: String(props.node.lang)}) : '코드 블록'
    }
    tabIndex={0}
    class="m-0 min-w-0 overflow-auto rounded-lg border border-solid border-ui-line bg-ui-soft
    p-2 font-mono text-xs leading-5 [white-space:inherit] [overflow-wrap:inherit]
    focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ui-focus"
  >
    <code>{props.node.value}</code>
    {props.trailing}
  </pre>
)
const SSpeechList = (props: {readonly node: List; readonly trailing?: JSX.Element}) => (
  <Dynamic
    component={props.node.ordered ? 'ol' : 'ul'}
    start={props.node.ordered ? (props.node.start ?? 1) : undefined}
    class="m-0 min-w-0 pl-5"
    classList={{'list-decimal': props.node.ordered === true, 'list-disc': !props.node.ordered}}
  >
    {children(props.node, () => props.trailing)}
  </Dynamic>
)
const renderFallback = (node: Nodes, trailing?: Accessor<JSX.Element>): JSX.Element => {
  switch (node.type) {
    case 'html':
    case 'yaml':
      return (
        <>
          <span data-speech-omit>{node.value}</span>
          {trailing?.()}
        </>
      )
    case 'image':
    case 'imageReference':
      return <span data-speech-omit>{node.alt ?? ''}</span>
    case 'definition':
    case 'footnoteDefinition':
      return null
    case 'footnoteReference':
      return <span data-speech-omit>{`[${node.label ?? node.identifier}]`}</span>
    default:
      return children(node, trailing)
  }
}
const renderNode = (node: Nodes, trailing?: Accessor<JSX.Element>): JSX.Element => {
  switch (node.type) {
    case 'text':
      return node.value
    case 'inlineCode':
      return <code class="rounded bg-ui-soft px-1 py-0.5 font-mono text-[.92em]">{node.value}</code>
    case 'strong':
      return <strong class="font-semibold">{children(node)}</strong>
    case 'emphasis':
      return <em>{children(node)}</em>
    case 'delete':
      return <del>{children(node)}</del>
    case 'paragraph':
      return (
        <p class="m-0 min-w-0">
          {children(node)}
          {trailing?.()}
        </p>
      )
    case 'heading':
      return (
        <Dynamic component={`h${node.depth}`} class="m-0 text-[14px] font-semibold leading-5">
          {children(node)}
          {trailing?.()}
        </Dynamic>
      )
    case 'code':
      return <SSpeechCode node={node} trailing={trailing?.()} />
    case 'table':
      return <SSpeechTable node={node} trailing={trailing?.()} />
    case 'list':
      return <SSpeechList node={node} trailing={trailing?.()} />
    case 'listItem':
      return <li class="my-0.5 min-w-0">{children(node, trailing)}</li>
    case 'blockquote':
      return (
        <blockquote class="m-0 min-w-0 border-0 border-l-2 border-solid border-ui-border pl-2 text-ui-muted">
          {children(node, trailing)}
        </blockquote>
      )
    case 'break':
      return <br />
    case 'thematicBreak':
      return <hr class="m-0 border-0 border-t border-solid border-ui-line" />
    default:
      return renderFallback(node, trailing)
  }
}

/** Renders Markdown syntax as elements; raw HTML remains escaped text. */
export const SSpeechMarkdownNode = (props: {
  readonly node: Nodes
  readonly trailing?: JSX.Element
}) => <>{renderNode(props.node, () => props.trailing)}</>
