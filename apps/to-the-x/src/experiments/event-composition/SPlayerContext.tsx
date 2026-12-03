import {For, Show} from 'solid-js'
import {type EventTask, type PlayerContext} from '../../game/events/player-context'
import {CONTEXT_SCALE, CONTEXT_STEP} from '../../game/events/context-score'
import {TASKS} from './catalog'
import {SQuantityField} from './SQuantityField'
import {useContextForm} from './use-context-form'
import {EVENT_ARTIFACTS} from '../../game/events/event-artifacts'

export interface SPlayerContextProps {
  readonly value: PlayerContext
  readonly place: string
  readonly task: EventTask
  readonly invalid?: boolean
  readonly onInput: (value: PlayerContext) => void
}
const CURRENT_FIELDS = [
  {key: 'personnel', label: '배치 인원'},
  {key: 'facility', label: '설비 상태'},
  {key: 'food', label: '식량'},
  {key: 'energy', label: '에너지'},
] as const
export const SPlayerContext = (props: SPlayerContextProps) => {
  const form = useContextForm({
    onInput: (value) => props.onInput(value),
    place: () => props.place,
    task: () => props.task,
    value: () => props.value,
  })
  return (
    <details class="border-t border-line pt-4">
      <summary class="cursor-pointer text-sm text-muted">맥락</summary>
      <div class="mt-4 min-w-0 space-y-6">
        <fieldset class="m-0 grid min-w-0 grid-cols-2 gap-3 border-0 p-0">
          <legend class="mb-3 text-sm">연구 수준</legend>
          <For each={TASKS}>
            {(task) => (
              <SQuantityField
                label={task.name}
                value={props.value.current.research[task.id] ?? 0}
                {...CONTEXT_SCALE}
                step={CONTEXT_STEP}
                showRange
                invalid={form.invalid('current', 'research', task.id)}
                onInput={(value) => form.research(task.id, value)}
              />
            )}
          </For>
        </fieldset>
        <fieldset class="m-0 grid min-w-0 grid-cols-2 gap-3 border-0 p-0">
          <legend class="mb-3 text-sm">현재 상태</legend>
          <For each={CURRENT_FIELDS}>
            {(field) => (
              <SQuantityField
                label={field.label}
                value={props.value.current[field.key]}
                {...CONTEXT_SCALE}
                step={CONTEXT_STEP}
                showRange
                invalid={form.invalid('current', field.key)}
                onInput={(value) => form.current({[field.key]: value})}
              />
            )}
          </For>
        </fieldset>
        <fieldset class="m-0 grid min-w-0 gap-3 border-0 p-0">
          <legend class="mb-3 text-sm">아티팩트</legend>
          <For each={EVENT_ARTIFACTS}>
            {(artifact) => (
              <label class="flex items-center gap-2 text-sm text-muted">
                <input
                  type="checkbox"
                  checked={props.value.artifacts.some((owned) => owned.id === artifact.id)}
                  onChange={(event) => form.artifact(artifact.id, event.currentTarget.checked)}
                />
                {artifact.name}
              </label>
            )}
          </For>
        </fieldset>
        <Show when={props.invalid}>
          <p class="m-0 text-sm text-error" role="alert">
            입력값을 확인해 주세요
          </p>
        </Show>
      </div>
    </details>
  )
}
