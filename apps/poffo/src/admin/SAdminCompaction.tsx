import type {JSX} from '@solidjs/web'
import {createSignal, Show, untrack} from 'solid-js'
import {
  cloudCompactionPolicy,
  type CloudCompactionPolicy,
  DEFAULT_CLOUD_COMPACTION,
  MAXIMUM_COMPACTION_PERCENT,
  MAXIMUM_COMPACTION_TURNS,
  MINIMUM_COMPACTION_PERCENT,
  MINIMUM_COMPACTION_TURNS,
} from '../companion/compaction-policy'
import type {AdminModelSettings} from '../companion/model-settings'

interface SAdminCompactionProps {
  readonly busy: boolean
  readonly policy: CloudCompactionPolicy
  readonly onSave: (policy: CloudCompactionPolicy | null) => Promise<AdminModelSettings | null>
}

const threshold = (policy: CloudCompactionPolicy) =>
  policy.method === 'tokens' ? policy.percent : policy.turns

export const SAdminCompaction = (props: SAdminCompactionProps) => {
  const [method, setMethod] = createSignal<CloudCompactionPolicy['method']>(
    untrack(() => props.policy.method),
  )
  const [value, setValue] = createSignal(untrack(() => String(threshold(props.policy))))
  const byTokens = () => method() === 'tokens'
  const candidate = () =>
    cloudCompactionPolicy.safeParse(
      byTokens()
        ? {method: 'tokens', percent: Number(value())}
        : {method: 'turns', turns: Number(value())},
    ).data
  const changed = () =>
    method() !== props.policy.method || Number(value()) !== threshold(props.policy)
  const usingDefault = () =>
    props.policy.method === 'tokens' && props.policy.percent === DEFAULT_CLOUD_COMPACTION.percent

  const handleMethod: JSX.EventHandler<HTMLSelectElement, Event> = (event) => {
    const next = event.currentTarget.value
    if (next !== 'tokens' && next !== 'turns') {
      return
    }
    setMethod(next)
    const start =
      next === props.policy.method
        ? threshold(props.policy)
        : next === 'tokens'
          ? DEFAULT_CLOUD_COMPACTION.percent
          : MINIMUM_COMPACTION_TURNS
    setValue(String(start))
  }
  const handleValue: JSX.EventHandler<HTMLInputElement, InputEvent> = (event) =>
    setValue(event.currentTarget.value)
  const apply = async (policy: CloudCompactionPolicy | null) => {
    const saved = await props.onSave(policy)
    if (saved !== null) {
      setMethod(saved.compaction.method)
      setValue(String(threshold(saved.compaction)))
    }
  }
  const submit: JSX.EventHandler<HTMLFormElement, SubmitEvent> = async (event) => {
    event.preventDefault()
    const policy = candidate()
    if (policy !== undefined && changed()) {
      await apply(policy)
    }
  }
  const reset = () => apply(null)

  return (
    <section aria-labelledby="cloud-compaction" class="admin-card min-w-0 p-5 sm:p-6">
      <h2 id="cloud-compaction" class="m-0 text-lg font-semibold">
        대화 압축
      </h2>
      <p class="mb-0 mt-1 text-sm text-ui-muted">클라우드 대화에 적용됩니다.</p>
      <form class="mt-4 grid gap-3" onSubmit={submit}>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="grid gap-1 text-sm font-medium">
            압축 방식
            <select class="admin-input" disabled={props.busy} onChange={handleMethod}>
              <option value="tokens" selected={byTokens()}>
                입력 토큰 비율
              </option>
              <option value="turns" selected={!byTokens()}>
                완료된 대화 횟수
              </option>
            </select>
          </label>
          <label class="grid gap-1 text-sm font-medium">
            {byTokens() ? '입력 토큰 한도 비율 (%)' : '완료된 대화 왕복 횟수'}
            <input
              class="admin-input"
              disabled={props.busy}
              max={byTokens() ? MAXIMUM_COMPACTION_PERCENT : MAXIMUM_COMPACTION_TURNS}
              min={byTokens() ? MINIMUM_COMPACTION_PERCENT : MINIMUM_COMPACTION_TURNS}
              onInput={handleValue}
              required
              type="number"
              value={value()}
            />
          </label>
        </div>
        <div class="flex flex-wrap justify-end gap-2">
          <Show when={!usingDefault()}>
            <button class="admin-secondary" disabled={props.busy} onClick={reset} type="button">
              압축 기본값 복원
            </button>
          </Show>
          <button
            class="admin-primary"
            disabled={props.busy || !changed() || candidate() === undefined}
            type="submit"
          >
            압축 설정 적용
          </button>
        </div>
      </form>
    </section>
  )
}
