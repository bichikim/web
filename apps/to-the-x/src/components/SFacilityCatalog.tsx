import {SEncyclopediaSplit} from './SEncyclopediaSplit'
import {createMemo, For} from 'solid-js'
import {FACILITIES} from '../game/catalog'
import {BUILDABLE_FACILITIES, type GameState} from '../game/types'
import {facilityDetails} from './facility-details'
import {facilityHref, type FacilityLocation} from './encyclopedia-location'
import {SFacilityDetails} from './SFacilityDetails'
const summary = (kind: (typeof BUILDABLE_FACILITIES)[number]) => {
  const first = facilityDetails({kind}).output[0]
  return first === undefined ? '' : `${first.label} ${first.value}`
}
export interface SFacilityCatalogProps {
  readonly location: FacilityLocation
  readonly state: GameState | null
}
export const SFacilityCatalog = (props: SFacilityCatalogProps) => {
  const planet = createMemo(() =>
    props.state?.planets.find((entry) => entry.id === props.location.planet),
  )
  const building = createMemo(() =>
    planet()?.buildings.find(
      (entry) => entry.id === props.location.building && entry.kind === props.location.kind,
    ),
  )
  return (
    <SEncyclopediaSplit
      list={
        <nav
          class="flex h-full min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain
            border-b border-line p-2 md:border-b-0"
          aria-label="시설 목록"
        >
          <ul class="m-0 grid list-none gap-1 p-0">
            <For each={BUILDABLE_FACILITIES}>
              {(kind) => (
                <li>
                  <a
                    href={facilityHref({kind})}
                    class={[
                      [
                        'flex min-h-11 flex-col justify-center gap-1 border border-transparent px-3 py-1',
                        'text-sm text-paper no-underline hover:bg-panel focus-visible:outline-signal',
                      ].join(' '),
                      {
                        'bg-panel': props.location.kind === kind,
                        'border-signal': props.location.kind === kind,
                      },
                    ]}
                    aria-current={props.location.kind === kind ? 'page' : undefined}
                  >
                    <span>{FACILITIES[kind].name}</span>
                    <span class="text-xs text-muted">{summary(kind)}</span>
                  </a>
                </li>
              )}
            </For>
          </ul>
        </nav>
      }
    >
      <SFacilityDetails
        kind={props.location.kind}
        planet={building() === undefined ? undefined : planet()}
        building={building()}
      />
    </SEncyclopediaSplit>
  )
}
