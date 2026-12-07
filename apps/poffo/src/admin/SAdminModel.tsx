import type {JSX} from '@solidjs/web'
import {createSignal, For, Show, untrack} from 'solid-js'
import {
  type AdminModelSettings,
  type CompanionModel,
  MODEL_PRIORITY_MAXIMUM,
  modelPriority,
} from '../companion/model-settings'
import {providerName, SModelPriorityRow} from './SModelPriorityRow'

interface SAdminModelProps {
  readonly busy: boolean
  readonly settings: AdminModelSettings
  readonly onSave: (
    priority: ReadonlyArray<CompanionModel> | null,
  ) => Promise<AdminModelSettings | null>
}

const initialPriority = (settings: AdminModelSettings): ReadonlyArray<CompanionModel> => {
  const first = settings.providers[0]
  if (settings.priority.length > 0) {
    return settings.priority
  }
  return first === undefined ? [] : [{model: first.defaultModel ?? '', provider: first.id}]
}

export const SAdminModel = (props: SAdminModelProps) => {
  const [draft, setDraft] = createSignal(untrack(() => initialPriority(props.settings)))
  const parsed = () => modelPriority.min(1).safeParse(draft())
  const canSave = () => {
    const {data} = parsed()
    const {priority, providers} = props.settings
    return (
      data !== undefined &&
      data.every(({provider}) => providers.some(({id}) => id === provider)) &&
      (data.length !== priority.length ||
        data.some(
          ({model, provider}, index) =>
            model !== priority[index]?.model || provider !== priority[index]?.provider,
        ))
    )
  }
  const handleAdd = () => {
    const first = props.settings.providers[0]
    if (first !== undefined && draft().length < MODEL_PRIORITY_MAXIMUM) {
      setDraft((entries) => [...entries, {model: '', provider: first.id}])
    }
  }
  const updateRow = (index: number, model: CompanionModel) =>
    setDraft((entries) => entries.toSpliced(index, 1, model))
  const removeRow = (index: number) => setDraft((entries) => entries.toSpliced(index, 1))
  const moveRow = (index: number, target: number) => {
    const entries = draft()
    const current = entries[index]
    const neighbor = entries[target]
    if (current !== undefined && neighbor !== undefined) {
      setDraft(entries.with(index, neighbor).with(target, current))
    }
  }
  const apply = async (priority: ReadonlyArray<CompanionModel> | null) => {
    const settings = await props.onSave(priority)
    if (settings !== null) {
      setDraft(initialPriority(settings))
    }
  }
  const handleSubmit: JSX.EventHandler<HTMLFormElement, SubmitEvent> = async (event) => {
    event.preventDefault()
    const {data} = parsed()
    if (data !== undefined && canSave()) {
      await apply(data)
    }
  }
  const handleReset = () => apply(null)

  return (
    <div class="grid min-w-0 items-start gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section
        aria-labelledby="active-model"
        class="min-w-0 rounded-2xl bg-teal-950 p-5 text-white sm:p-7"
      >
        <h2 id="active-model" class="m-0 text-sm font-semibold text-teal-100">
          현재 적용 중
        </h2>
        <div class="mt-4" aria-live="polite">
          <ol class="m-0 grid gap-3 pl-5">
            <For each={props.settings.priority}>
              {(model) => (
                <li class="min-w-0 pl-1">
                  <span class="block break-all font-semibold" translate="no">
                    {model.model}
                  </span>
                  <span class="text-sm text-teal-100">{providerName[model.provider]}</span>
                </li>
              )}
            </For>
          </ol>
          <Show when={props.settings.priority.length === 0}>
            <p class="m-0">설정된 모델 없음</p>
          </Show>
          <p class="mb-0 mt-4 text-sm text-teal-100">
            {props.settings.source === 'saved' ? '관리자 설정' : '서버 기본값'}
          </p>
        </div>
      </section>
      <section class="min-w-0 rounded-2xl border border-solid border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <h2 class="m-0 text-lg font-semibold">모델 우선순위</h2>
        <p class="mb-0 mt-1 text-sm text-slate-600">
          응답을 받지 못하면 다음 순위 모델을 시도합니다.
        </p>
        <form onSubmit={handleSubmit} class="mt-5 grid gap-4">
          <For each={draft()} keyed={false}>
            {(model, index) => (
              <SModelPriorityRow
                model={model()}
                index={index}
                count={draft().length}
                providers={props.settings.providers}
                busy={props.busy}
                onChange={(value) => updateRow(index, value)}
                onMove={(target) => moveRow(index, target)}
                onRemove={() => removeRow(index)}
              />
            )}
          </For>
          <button
            class="admin-secondary"
            type="button"
            onClick={handleAdd}
            disabled={
              props.busy ||
              props.settings.providers.length === 0 ||
              draft().length >= MODEL_PRIORITY_MAXIMUM
            }
          >
            예비 모델 추가
          </button>
          <button class="admin-primary" type="submit" disabled={props.busy || !canSave()}>
            우선순위 적용
          </button>
        </form>
        <Show when={props.settings.source === 'saved'}>
          <button
            class="admin-secondary mt-3 w-full"
            type="button"
            onClick={handleReset}
            disabled={props.busy}
          >
            서버 기본값으로 되돌리기
          </button>
        </Show>
      </section>
    </div>
  )
}
