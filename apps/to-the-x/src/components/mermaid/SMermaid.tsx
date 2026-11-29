import {createMemo, createUniqueId, Loading, Show} from 'solid-js'
import {renderMermaid} from './render-mermaid'

export interface SMermaidProps {
  readonly definition?: string
  readonly source?: string
}
export const SMermaid = (props: SMermaidProps) => {
  const id = `diagram-${createUniqueId()}`
  const svg = createMemo(() =>
    renderMermaid({
      definition: props.definition ?? '',
      id,
      source: props.source ?? 'colony/index.md',
    }),
  )
  const source = (
    <pre class="m-0 min-w-0 whitespace-pre-wrap break-words border border-line p-2 text-xs">
      <code>{props.definition}</code>
    </pre>
  )
  return (
    <Loading fallback={source}>
      <Show when={svg()} fallback={source}>
        {(content) => (
          <div role="group" aria-label="변형 경로" class="s-mermaid min-w-0">
            {content()}
          </div>
        )}
      </Show>
    </Loading>
  )
}
