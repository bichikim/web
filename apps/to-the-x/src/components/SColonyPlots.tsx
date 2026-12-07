import {For, Show} from 'solid-js'
import {facilityDisplayName} from '../game/facilities'
import type {Building} from '../game/types'
import type {ProjectedColonyPlots} from '../rendering/project-colony-plots'

interface SColonyPlotsProps {
  readonly buildings: readonly Building[]
  readonly height: number
  readonly plots: ProjectedColonyPlots
  readonly width: number
  readonly selected?: string
  readonly onSelect?: (id: string) => void
}

const YARD = 'M-5 5h10M-3 5V-5h8v4m-8-2h8M-5 5l2-2 2 2'
const FACILITY = 'M-5 4v-4l3-2v2l3-2v6zm6 0V-5h3v9z'

export const SColonyPlots = (props: SColonyPlotsProps) => (
  <svg
    role="group"
    aria-label="개발 면적"
    class="pointer-events-none absolute inset-0 h-full w-full"
    viewBox={`0 0 ${props.width} ${props.height}`}
  >
    <path d={props.plots.vacant} class="fill-ink/25" />
    <path d={props.plots.vacantBorder} class="fill-none stroke-muted/90 [stroke-width:1.4]" />
    <For each={props.buildings}>
      {(building) => {
        const plot = () => props.plots.facilities.get(building.id)
        const selected = () => props.selected === building.id
        const select = () => props.onSelect?.(building.id)
        const handleKey = (event: KeyboardEvent) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            select()
          }
        }
        return (
          <Show when={plot()}>
            {(current) => (
              <g
                role="button"
                tabindex={0}
                aria-label={facilityDisplayName(building)}
                aria-pressed={selected() ? 'true' : 'false'}
                class="pointer-events-auto group cursor-pointer outline-none"
                onClick={select}
                onKeyDown={handleKey}
              >
                <title>{facilityDisplayName(building)}</title>
                <path
                  d={current().path}
                  class={{
                    'fill-amber/75': selected(),
                    'fill-signal/55 group-hover:fill-signal/85': !selected(),
                  }}
                />
                <path
                  d={current().border}
                  class={[
                    'pointer-events-none fill-none group-focus-visible:stroke-paper [stroke-width:1.8]',
                    {'stroke-paper': selected(), 'stroke-signal': !selected()},
                  ]}
                />
                <Show when={current().marker}>
                  {(marker) => (
                    <path
                      d={
                        building.kind === 'construction-yard' || building.kind === 'shipyard'
                          ? YARD
                          : FACILITY
                      }
                      class="pointer-events-none fill-none stroke-deep
                        [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.4]"
                      transform={`translate(${marker().x} ${marker().y})`}
                    />
                  )}
                </Show>
              </g>
            )}
          </Show>
        )
      }}
    </For>
  </svg>
)
