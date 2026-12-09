import {For, Match, Show, Switch} from 'solid-js'
import {daysUntil} from '../game/journey-time'
import type {Reading} from './observation'

export interface SReadingsProps {
  readonly rows: readonly Reading[]
  readonly monthDay?: number
  readonly onFacilitySelect?: (id: string) => void
}
export const SReadings = (props: SReadingsProps) => {
  return (
    <>
      <dl class="m-0 grid gap-0.5 text-xs lg:text-sm">
        <For each={props.rows}>
          {(row) => (
            <div class="flex min-w-0 flex-wrap items-start justify-between gap-x-2 leading-4 lg:leading-6">
              <dt class="flex min-w-0 items-center gap-1 text-muted">
                <Switch
                  fallback={
                    <>
                      <Show when={row.icon}>
                        {(icon) => <img src={icon()} alt="" class="h-7.5 w-7.5 shrink-0" />}
                      </Show>
                      {row.label}
                    </>
                  }
                >
                  <Match when={props.onFacilitySelect === undefined ? undefined : row.facilityId}>
                    {(facility) => (
                      <button
                        type="button"
                        class="cursor-pointer bg-transparent p-0 text-left text-signal underline decoration-line
                          hover:decoration-signal focus-visible:outline-signal"
                        onClick={() => props.onFacilitySelect?.(facility())}
                      >
                        {row.label}
                      </button>
                    )}
                  </Match>
                  <Match when={row.href}>
                    {(href) => (
                      <a
                        class="inline-flex items-center gap-1 text-signal underline decoration-line
                          hover:decoration-signal focus-visible:outline-signal"
                        href={href()}
                      >
                        <Show when={row.icon}>
                          {(icon) => <img src={icon()} alt="" class="h-7.5 w-7.5 shrink-0" />}
                        </Show>
                        <span>
                          {row.label}
                          <Show when={row.countdownMonths !== undefined}>까지</Show>
                        </span>
                      </a>
                    )}
                  </Match>
                </Switch>
                {row.countdownMonths === undefined ? ': ' : ''}
              </dt>
              <dd class={['s-stat m-0 shrink-0 text-right', {'text-amber': row.warning === true}]}>
                {row.countdownMonths === undefined
                  ? row.value
                  : `${daysUntil(row.countdownMonths, props.monthDay)}일`}
              </dd>
              <Show when={row.detail}>
                {(detail) => (
                  <dd class="m-0 w-full text-[0.65rem] leading-4 text-muted lg:text-xs">
                    {detail()}
                  </dd>
                )}
              </Show>
            </div>
          )}
        </For>
      </dl>
    </>
  )
}
