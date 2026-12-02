import {For, Show} from 'solid-js'

interface NodeIdentity {
  readonly id: number
}

interface TextNode extends NodeIdentity {
  readonly kind: 'Text'
  readonly text: string
}

interface ContainerNode extends NodeIdentity {
  readonly kind: 'Column' | 'List' | 'Row'
  readonly children: readonly ScreenNode[]
}

interface ButtonNode extends NodeIdentity {
  readonly kind: 'Button'
  readonly label: string
  readonly index: number
  readonly disabled: boolean
}

interface MeterNode extends NodeIdentity {
  readonly kind: 'Meter'
  readonly label: string
  readonly value: number
  readonly max: number
}

export type ScreenNode = TextNode | ContainerNode | ButtonNode | MeterNode

interface ScreenContentProps {
  readonly nodes: readonly ScreenNode[]
  readonly onChoose: (index: number) => void
}

interface ScreenItemProps {
  readonly node: ScreenNode
  readonly onChoose: (index: number) => void
}

function ScreenItem(props: ScreenItemProps) {
  const button = () => props.node.kind === 'Button' && props.node
  const meter = () => props.node.kind === 'Meter' && props.node
  const text = () => props.node.kind === 'Text' && props.node
  const list = () => props.node.kind === 'List' && props.node
  const layout = () => {
    const node = props.node
    return (node.kind === 'Row' || node.kind === 'Column') && node
  }

  return (
    <>
      <Show when={text()}>
        {(node) => <p class="m-0 whitespace-pre-line text-sm leading-relaxed">{node().text}</p>}
      </Show>
      <Show when={button()}>
        {(node) => (
          <button
            type="button"
            data-screen-choice={node().index}
            disabled={node().disabled}
            class="min-h-11 cursor-pointer rounded-lg border border-emerald-300 bg-emerald-200 px-4
              font-semibold text-slate-950 hover:bg-emerald-100 focus-visible:outline-2
              focus-visible:outline-offset-2 focus-visible:outline-emerald-300 disabled:opacity-50"
            onClick={() => props.onChoose(node().index)}
          >
            {node().label}
          </button>
        )}
      </Show>
      <Show when={meter()}>
        {(node) => (
          <div class="grid min-w-32 flex-1 gap-1 rounded-lg bg-slate-800 px-3 py-2">
            <span class="text-sm tabular-nums">
              {node().label} {node().value}/{node().max}
            </span>
            <meter
              class="block h-4 w-full"
              aria-label={node().label}
              min={0}
              max={node().max}
              value={node().value}
            />
          </div>
        )}
      </Show>
      <Show when={list()}>
        {(node) => (
          <ul class="m-0 grid gap-1.5 pl-5">
            <For each={node().children} keyed={(child) => child.id}>
              {(child) => (
                <li>
                  <ScreenItem node={child()} onChoose={props.onChoose} />
                </li>
              )}
            </For>
          </ul>
        )}
      </Show>
      <Show when={layout()}>
        {(node) => (
          <div
            class="flex flex-wrap gap-2 data-[vertical=true]:flex-col"
            data-vertical={node().kind === 'Column' ? 'true' : undefined}
          >
            <ScreenContent nodes={node().children} onChoose={props.onChoose} />
          </div>
        )}
      </Show>
    </>
  )
}

export function ScreenContent(props: ScreenContentProps) {
  return (
    <For each={props.nodes} keyed={(node) => node.id}>
      {(node) => <ScreenItem node={node()} onChoose={props.onChoose} />}
    </For>
  )
}
