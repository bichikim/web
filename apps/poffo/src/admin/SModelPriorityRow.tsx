import type {JSX} from '@solidjs/web'
import {For, Show} from 'solid-js'
import {
  type AdminModelSettings,
  type CompanionModel,
  MODEL_ID_MAXIMUM_LENGTH,
  modelProvider,
} from '../companion/model-settings'

export const providerName = {openai: 'OpenAI', openrouter: 'OpenRouter'}

interface SModelPriorityRowProps {
  readonly model: CompanionModel
  readonly index: number
  readonly count: number
  readonly providers: AdminModelSettings['providers']
  readonly busy: boolean
  readonly onChange: (model: CompanionModel) => void
  readonly onMove: (index: number) => void
  readonly onRemove: () => void
}

export const SModelPriorityRow = (props: SModelPriorityRowProps) => {
  const priority = () => `${props.index + 1}순위`
  const hasProvider = () => props.providers.some(({id}) => id === props.model.provider)
  const handleProvider: JSX.EventHandler<HTMLSelectElement, Event> = (event) => {
    const provider = modelProvider.safeParse(event.currentTarget.value).data
    const option = props.providers.find(({id}) => id === provider)
    if (option !== undefined) {
      props.onChange({model: option.defaultModel ?? '', provider: option.id})
    }
  }
  const handleModel: JSX.EventHandler<HTMLInputElement, InputEvent> = (event) =>
    props.onChange({model: event.currentTarget.value, provider: props.model.provider})
  const moveUp = () => props.onMove(props.index - 1)
  const moveDown = () => props.onMove(props.index + 1)

  return (
    <fieldset
      disabled={props.busy}
      class="m-0 grid min-w-0 gap-3 rounded-xl border border-solid border-ui-line p-3
        lg:grid-cols-[minmax(0,9rem)_minmax(0,1fr)]"
    >
      <legend class="px-1 text-sm font-semibold">{priority()}</legend>
      <label class="grid gap-1 text-sm font-medium">
        제공자
        <select class="admin-input" aria-label={`${priority()} 제공자`} onChange={handleProvider}>
          <Show when={!hasProvider()}>
            <option value={props.model.provider} selected disabled>
              {providerName[props.model.provider]} (연결 끊김)
            </option>
          </Show>
          <For each={props.providers}>
            {(provider) => (
              <option value={provider.id} selected={props.model.provider === provider.id}>
                {providerName[provider.id]}
              </option>
            )}
          </For>
        </select>
      </label>
      <label class="grid gap-1 text-sm font-medium">
        모델 ID
        <input
          class="admin-input"
          aria-label={`${priority()} 모델 ID`}
          maxlength={MODEL_ID_MAXIMUM_LENGTH}
          required
          spellcheck={false}
          autocomplete="off"
          value={props.model.model}
          onInput={handleModel}
        />
      </label>
      <Show when={props.count > 1}>
        <div class="flex flex-wrap gap-2 lg:col-span-2 lg:justify-end">
          <button
            class="admin-secondary"
            type="button"
            aria-label={`${priority()} 위로`}
            disabled={props.index === 0}
            onClick={moveUp}
          >
            위로
          </button>
          <button
            class="admin-secondary"
            type="button"
            aria-label={`${priority()} 아래로`}
            disabled={props.index + 1 === props.count}
            onClick={moveDown}
          >
            아래로
          </button>
          <button
            class="admin-secondary"
            type="button"
            aria-label={`${priority()} 삭제`}
            onClick={() => props.onRemove()}
          >
            삭제
          </button>
        </div>
      </Show>
    </fieldset>
  )
}
