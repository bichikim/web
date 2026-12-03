import {For} from 'solid-js'
import type {ObservationGroup} from './observation'
import {SReadings} from './SReadings'

export interface SObservationGroupsProps {
  readonly groups: readonly ObservationGroup[]
  readonly monthDay?: number
  readonly onFacilityLocate?: (site: string, id: string) => void
}
export const SObservationGroups = (props: SObservationGroupsProps) => {
  return (
    <>
      <ul class="m-0 flex list-none flex-col gap-3 p-0">
        <For each={props.groups}>
          {(group) => (
            <li class="min-w-0">
              <h4 class="m-0 mb-1 text-sm font-medium text-signal">{group.title}</h4>
              <SReadings
                rows={group.rows}
                monthDay={props.monthDay}
                onFacilitySelect={
                  props.onFacilityLocate === undefined
                    ? undefined
                    : (id) => props.onFacilityLocate?.(group.id, id)
                }
              />
            </li>
          )}
        </For>
      </ul>
    </>
  )
}
