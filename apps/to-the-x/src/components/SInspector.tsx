import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  For,
  onCleanup,
  Show,
} from 'solid-js'
import type {GameState} from '../game/types'
import type {ChartView} from '../rendering/chart'
import {mothershipId} from '../game/mothership-fleet'
import {facilityObservation, observation, type ObservationTab} from './observation'
import {SReadings} from './SReadings'
import {SObservationGroups} from './SObservationGroups'

export interface SInspectorProps {
  readonly state: GameState
  readonly monthDay?: number
  readonly selection: string
  readonly view: ChartView
  readonly facility?: string
  readonly onColonyOverview?: () => void
  readonly onFacilityLocate?: (site: string, id: string) => void
}
const TABS = [
  {id: 'overview', name: '개요'},
  {id: 'effects', name: '효과'},
  {id: 'resources', name: '자원'},
  {id: 'production', name: '생산'},
  {id: 'facilities', name: '설비'},
  {id: 'operations', name: '운영'},
  {id: 'survival', name: '생존'},
] as const
const useObservationGroups = (props: SInspectorProps) => {
  const facility = createMemo(() => {
    const id = props.facility
    return props.view === 'colony' && id !== undefined
      ? facilityObservation(props.state, props.selection, id)
      : undefined
  })
  const groups = createMemo(() =>
    (props.view === 'ship'
      ? TABS
      : TABS.filter((entry) =>
          facility() === undefined
            ? entry.id !== 'operations' && entry.id !== 'survival'
            : entry.id === 'overview',
        )
    )
      .map((entry) => ({
        ...entry,
        reading: facility() ?? observation(props.state, props.selection, props.view, entry.id),
      }))
      .filter(
        (entry) =>
          entry.id === 'overview' ||
          entry.reading.rows.length > 0 ||
          entry.reading.groups?.some((group) => group.rows.length > 0),
      ),
  )
  return groups
}
const activeSection = (
  host: HTMLElement,
  tabs: readonly ObservationTab[],
  sections: ReadonlyMap<ObservationTab, HTMLElement>,
): ObservationTab => {
  const offset = Math.ceil(host.scrollTop)
  const bottom =
    host.scrollHeight > host.clientHeight && offset + host.clientHeight >= host.scrollHeight
  const current = bottom
    ? tabs.at(-1)
    : tabs.findLast((tab) => (sections.get(tab)?.offsetTop ?? Infinity) <= offset)
  return current ?? 'overview'
}
export const SInspector = (props: SInspectorProps) => {
  const [tab, setTab] = createSignal<ObservationTab>('overview')
  const [element, setElement] = createSignal<HTMLDivElement>()
  const prefix = createUniqueId()
  const sections = new Map<ObservationTab, HTMLElement>()
  const groups = useObservationGroups(props)
  const tabIds = createMemo(() => groups().map(({id}) => id))
  const active = createMemo(() =>
    groups().some((entry) => entry.id === tab()) ? tab() : 'overview',
  )
  const baseOverview = () => (props.facility === undefined ? undefined : props.onColonyOverview)
  const facilitySite = () => (props.view === 'ship' ? mothershipId(props.state) : props.selection)
  const locateFacility = (id: string) => props.onFacilityLocate?.(facilitySite(), id)
  const identity = createMemo(() => `${props.view}:${props.selection}:${props.facility ?? ''}`)
  const scrollToGroup = (id: ObservationTab) => {
    const returnToBase = baseOverview()
    if (id === 'overview' && returnToBase !== undefined) {
      returnToBase()
      return
    }
    const section = sections.get(id)
    if (section !== undefined) {
      setTab(id)
      element()?.scrollTo({behavior: 'smooth', top: section.offsetTop})
    }
  }
  const handleScroll = () => {
    const host = element()
    if (host === undefined) {
      return
    }
    setTab(activeSection(host, tabIds(), sections))
  }
  createEffect(
    () => [identity(), element()] as const,
    ([, host]) => {
      setTab('overview')
      host?.scrollTo({behavior: 'instant', top: 0})
    },
  )
  createEffect(
    () => [element(), tabIds()] as const,
    ([host, ids]) => {
      if (host === undefined || typeof globalThis.ResizeObserver === 'undefined') {
        return
      }
      const observer = new ResizeObserver(handleScroll)
      observer.observe(host)
      ids.forEach((id) => {
        const section = sections.get(id)
        if (section !== undefined) {
          observer.observe(section)
        }
      })
      return () => observer.disconnect()
    },
  )
  return (
    <aside
      class="flex h-full min-h-0 min-w-0 flex-col gap-1 p-1 lg:gap-2 lg:p-3"
      aria-label="관측 정보"
    >
      <nav class="flex shrink-0 gap-1" aria-label="정보 분류">
        <For each={TABS}>
          {(item) => (
            <Show when={groups().some((entry) => entry.id === item.id)}>
              <button
                class={[
                  'min-h-6 px-2 py-0 text-xs',
                  {
                    's-button': baseOverview() !== undefined,
                    's-choice': baseOverview() === undefined,
                  },
                ]}
                aria-pressed={
                  baseOverview() === undefined
                    ? active() === item.id
                      ? 'true'
                      : 'false'
                    : undefined
                }
                aria-controls={`${prefix}-${item.id}`}
                onClick={() => scrollToGroup(item.id)}
              >
                <Show when={baseOverview() !== undefined}>
                  <span aria-hidden="true">‹</span>
                </Show>
                {item.name}
              </button>
            </Show>
          )}
        </For>
      </nav>
      <h2 class="m-0 min-w-0 shrink-0 truncate text-sm font-medium">{groups()[0].reading.title}</h2>
      <div
        class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:outline-signal"
        tabindex={0}
        onScroll={handleScroll}
        ref={setElement}
      >
        <Show when={identity()} keyed>
          {(_identity) => (
            <For each={groups()}>
              {(group) => {
                const rememberSection = (section: HTMLElement) => sections.set(group.id, section)
                onCleanup(() => sections.delete(group.id))
                return (
                  <section
                    id={`${prefix}-${group.id}`}
                    aria-label={group.name}
                    class="mb-5"
                    ref={rememberSection}
                  >
                    <h3 class="m-0 mb-2 border-b border-line pb-1 text-xs font-medium text-muted">
                      {group.name}
                    </h3>
                    <SReadings
                      rows={group.reading.rows}
                      monthDay={props.monthDay}
                      onFacilitySelect={
                        group.id === 'facilities' && props.onFacilityLocate !== undefined
                          ? locateFacility
                          : undefined
                      }
                    />
                    <Show when={group.reading.groups}>
                      {(items) => (
                        <SObservationGroups
                          groups={items()}
                          monthDay={props.monthDay}
                          onFacilityLocate={props.onFacilityLocate}
                        />
                      )}
                    </Show>
                  </section>
                )
              }}
            </For>
          )}
        </Show>
      </div>
    </aside>
  )
}
