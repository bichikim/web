import {For, Show, untrack} from 'solid-js'
import {MAXIMUM_NAME, MAXIMUM_TEXT, type PastDecision} from '../../game/events/player-context'
import {CONTEXT_SCALE, CONTEXT_STEP} from '../../game/events/context-score'
import {TASKS} from './catalog'
import {SChoiceField} from './SChoiceField'
import {SQuantityField} from './SQuantityField'

export interface SDecisionEditorProps {
  readonly value: PastDecision
  readonly invalid: (...path: string[]) => boolean
  readonly onInput: (patch: Partial<PastDecision>) => void
  readonly onRemove: () => void
}
const CHOICES = [
  {id: 'resolve', name: '행동'},
  {id: 'ignore', name: '무시'},
] as const
const CONDITION_FIELDS = [
  {key: 'food', label: '식량'},
  {key: 'energy', label: '에너지'},
  {key: 'researchLevel', label: '연구 수준'},
  {key: 'risk', label: '실패'},
] as const
export const SDecisionEditor = (props: SDecisionEditorProps) => {
  const initialOpen = untrack(() => props.value.summary === '')
  const handleConditions = (event: Event & {currentTarget: HTMLInputElement}) =>
    props.onInput({
      conditions: event.currentTarget.checked
        ? {
            energy: Number.NaN,
            food: Number.NaN,
            researchLevel: Number.NaN,
            risk: Number.NaN,
          }
        : undefined,
    })
  const condition = (key: keyof NonNullable<PastDecision['conditions']>, value: number) => {
    const conditions = props.value.conditions
    if (conditions !== undefined) {
      props.onInput({conditions: {...conditions, [key]: value}})
    }
  }
  return (
    <details class="min-w-0 border-t border-line pt-3" open={initialOpen}>
      <summary class="cursor-pointer text-sm text-paper">
        {props.value.place}
        <Show when={props.value.summary !== ''}>
          <span class="mt-1 block truncate text-xs text-muted">{props.value.summary}</span>
        </Show>
      </summary>
      <div class="mt-3 grid min-w-0 gap-3">
        <label class="grid min-w-0 gap-2 text-sm text-muted">
          장소 이름
          <input
            class={['s-select w-full', {'border-error': props.invalid('place')}]}
            type="text"
            maxlength={MAXIMUM_NAME}
            value={props.value.place}
            aria-invalid={props.invalid('place') ? 'true' : undefined}
            onInput={(event) => props.onInput({place: event.currentTarget.value})}
          />
        </label>
        <SChoiceField
          label="위기 해결 방법"
          choices={TASKS}
          value={props.value.task}
          onChange={(task) => props.onInput({task})}
        />
        <div class="grid grid-cols-2 gap-3">
          <SChoiceField
            label="선택"
            choices={CHOICES}
            value={props.value.choice}
            onChange={(choice) => props.onInput({choice})}
          />
          <SQuantityField
            label="중요도"
            {...CONTEXT_SCALE}
            step={CONTEXT_STEP}
            showRange
            value={props.value.importance}
            invalid={props.invalid('importance')}
            onInput={(importance) => props.onInput({importance})}
          />
        </div>
        <label class="grid min-w-0 gap-2 text-sm text-muted">
          과거 결정
          <textarea
            class={[
              's-select w-full resize-y leading-relaxed',
              {'border-error': props.invalid('summary')},
            ]}
            rows={3}
            maxlength={MAXIMUM_TEXT}
            value={props.value.summary}
            aria-invalid={props.invalid('summary') ? 'true' : undefined}
            onInput={(event) => props.onInput({summary: event.currentTarget.value})}
          />
        </label>
        <label class="flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={props.value.conditions !== undefined}
            onChange={handleConditions}
          />
          당시 상태
        </label>
        <Show when={props.value.conditions !== undefined}>
          <fieldset class="m-0 grid min-w-0 grid-cols-2 gap-3 border-0 p-0" aria-label="당시 상태">
            <For each={CONDITION_FIELDS}>
              {(field) => (
                <SQuantityField
                  label={field.label}
                  {...CONTEXT_SCALE}
                  step={CONTEXT_STEP}
                  showRange
                  value={props.value.conditions?.[field.key]}
                  invalid={props.invalid('conditions', field.key)}
                  onInput={(value) => condition(field.key, value)}
                />
              )}
            </For>
          </fieldset>
        </Show>
        <button type="button" class="s-button justify-self-end" onClick={() => props.onRemove()}>
          삭제
        </button>
      </div>
    </details>
  )
}
