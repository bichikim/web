import {createEffect, createMemo, createSignal, For, Show} from 'solid-js'
import type {Building, FacilityId, Planet} from '../game/types'
import {FACILITY_RULES} from '../game/facilities'
import {facilityDetails} from './facility-details'
import {facilityNotes} from './facility-notes'
import {SEncyclopediaMarkdown} from './SEncyclopediaMarkdown'
import {SReadings} from './SReadings'
import {facilityPersonnel} from './facility-personnel'
import {SSelect} from './SSelect'
export interface SFacilityDetailsProps {
  readonly kind: FacilityId
  readonly planet?: Planet
  readonly building?: Building
}
export const SFacilityDetails = (props: SFacilityDetailsProps) => {
  const [level, setLevel] = createSignal(1)
  const [group, setGroup] = createSignal<'output' | 'operation' | 'construction'>('output')
  createEffect(
    () => [props.kind, props.building?.id],
    () => {
      setLevel(1)
      setGroup('output')
    },
  )
  const detail = createMemo(() =>
    facilityDetails({
      building: props.building,
      kind: props.kind,
      level: level(),
      planet: props.planet,
    }),
  )
  const rows = createMemo(() => detail()[group()])
  const notes = createMemo(() => (group() === 'output' ? facilityNotes(props.kind) : null))
  return (
    <section class="flex h-full min-h-0 min-w-0 flex-col gap-1.5 p-3 lg:p-5" aria-label="시설 상세">
      <header class="flex shrink-0 items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 class="m-0 text-base font-medium lg:text-xl">{detail().name}</h2>
          <p class="m-0 text-xs text-muted">
            {props.planet?.name} {detail().status}
          </p>
        </div>
        <Show
          when={props.building === undefined}
          fallback={<span class="s-stat shrink-0 text-sm">Lv{detail().level}</span>}
        >
          <label class="flex shrink-0 items-center gap-2 text-xs text-muted">
            단계
            <SSelect
              class="min-h-8 py-1 text-xs"
              aria-label="개선 단계"
              value={String(level())}
              options={Array.from({length: FACILITY_RULES.maxLevel}, (_, index) => ({
                label: `Lv${index + 1}`,
                value: String(index + 1),
              }))}
              onChange={(value) => setLevel(Number(value))}
            />
          </label>
        </Show>
      </header>
      <Show when={props.building}>
        {(building) => <SReadings rows={facilityPersonnel(building())} />}
      </Show>
      <nav class="flex shrink-0 gap-1 border-b border-line pb-1" aria-label="시설 정보 분류">
        <For
          each={
            [
              {id: 'output', label: '생산·효과'},
              {id: 'operation', label: '운영 조건'},
              {id: 'construction', label: '건설·개선'},
            ] as const
          }
        >
          {(item) => (
            <button
              class={[
                's-choice min-h-7 px-2 py-0 text-xs',
                {
                  'bg-panel': group() === item.id,
                  'border-signal': group() === item.id,
                  'text-signal': group() === item.id,
                },
              ]}
              aria-pressed={group() === item.id ? 'true' : 'false'}
              onClick={() => setGroup(item.id)}
            >
              {item.label}
            </button>
          )}
        </For>
      </nav>
      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain text-sm">
        <Show when={group() === 'operation'}>
          <a
            href="#/encyclopedia/colony/facility-workforce"
            class="text-signal underline decoration-line hover:decoration-signal focus-visible:outline-signal"
          >
            시설 인원
          </a>
        </Show>
        <Show when={notes()}>
          {(article) => <SEncyclopediaMarkdown nodes={article().nodes} source={article().source} />}
        </Show>
        <dl class="m-0 text-sm">
          <For each={rows()}>
            {(row) => (
              <div class="flex items-start justify-between gap-3 border-b border-line/60 py-0.5">
                <dt class="text-muted">
                  {row.label}
                  {': '}
                </dt>
                <dd
                  class={[
                    's-stat m-0 text-right text-base',
                    {
                      'text-amber': row.warning === true,
                      'text-signal': row.warning !== true,
                    },
                  ]}
                >
                  {row.value}
                </dd>
              </div>
            )}
          </For>
        </dl>
      </div>
    </section>
  )
}
