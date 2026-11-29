import {createSignal, createUniqueId, For, Show} from 'solid-js'
import type {JSX} from '@solidjs/web'
import type {ResourceSource} from '../game/resource-sources'
import {formatDailyRate} from '../game/journey-time'
import {SResourceChange} from './SResourceChange'

export interface SResourceMenuProps {
  /** Resource name used by the trigger and its dropdown. */
  readonly label: string
  /** All stock and production locations, including disconnected sources. */
  readonly sources: readonly ResourceSource[]
  /** Unimplemented resources keep their value visible but cannot open the menu. */
  readonly disabled?: boolean
  /** Current stock and change display; omitted shows the resource name. */
  readonly children?: JSX.Element
  /** Selects any listed location regardless of supply connectivity; omitted makes the list read-only. */
  readonly onLocate?: (id: string) => void
}
export const SResourceMenu = (props: SResourceMenuProps) => {
  const id = `resource-${createUniqueId()}`
  const anchor = `--${id}`
  const [element, setElement] = createSignal<HTMLDivElement>()
  const enabled = () => !props.disabled && props.sources.length > 0
  const chooseSource = (source: ResourceSource) => {
    element()?.hidePopover()
    props.onLocate?.(source.id)
  }
  return (
    <>
      <button
        class={[
          'flex min-h-6 w-full min-w-0 flex-wrap content-center items-baseline gap-x-1 ',
          'bg-transparent p-0 text-left text-paper ',
          'enabled:cursor-pointer enabled:hover:text-signal focus-visible:outline-signal ',
          'enabled:hover:[&>span:first-child]:text-signal ',
          'disabled:cursor-default disabled:opacity-40 ',
          '[anchor-name:var(--resource-anchor)]',
        ].join('')}
        aria-label={props.label}
        aria-haspopup="dialog"
        disabled={!enabled()}
        title={props.disabled ? '미구현' : undefined}
        popovertarget={id}
        style={{'--resource-anchor': anchor}}
      >
        <Show when={props.children} fallback={props.label}>
          {props.children}
        </Show>
      </button>
      <div
        id={id}
        popover="auto"
        role="dialog"
        aria-label={props.label}
        class={[
          'fixed inset-auto m-0 mt-1 max-h-72 min-w-48 max-w-[calc(100vw-1rem)] ',
          'overflow-y-auto border border-line bg-panel p-1 text-xs text-paper ',
          '[position-anchor:var(--resource-anchor)] [position-area:bottom_span-right] ',
          '[position-try-fallbacks:flip-inline,flip-block]',
        ].join('')}
        style={{'--resource-anchor': anchor}}
        ref={setElement}
      >
        <ul class="m-0 flex list-none flex-col gap-1 p-0">
          <For each={props.sources}>
            {(source) => (
              <li>
                <button
                  class={[
                    [
                      'flex w-full items-center justify-between gap-4 bg-transparent px-2 py-2 ',
                      'text-left text-paper enabled:cursor-pointer hover:bg-line focus-visible:outline-signal ',
                      'disabled:cursor-default disabled:opacity-40',
                    ].join(''),
                    {'opacity-40': !source.available},
                  ]}
                  disabled={props.onLocate === undefined}
                  onClick={() => chooseSource(source)}
                >
                  <span>{source.name}</span>
                  <span class="s-stat inline-flex gap-1">
                    {Math.floor(source.amount)}
                    <Show when={source.consumption === undefined && source.production > 0}>
                      <SResourceChange value={source.production} />
                    </Show>
                  </span>
                </button>
                <Show when={source.consumption !== undefined}>
                  <dl class="m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-2 pb-2">
                    <dt class="text-muted">발전량</dt>
                    <dd class="s-stat m-0 text-right">{formatDailyRate(source.production)}</dd>
                    <dt class="text-muted">소비량</dt>
                    <dd class="s-stat m-0 text-right">
                      {formatDailyRate(source.consumption ?? 0)}
                    </dd>
                  </dl>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </div>
    </>
  )
}
