import type {JSX} from '@solidjs/web'
import {createEffect, createSignal, createUniqueId, onSettled, Show} from 'solid-js'
import {
  dailyLimit,
  formatPo,
  MAXIMUM_DAILY_LIMIT,
  type UsageAccount,
  type UserLimit,
} from '../companion/usage-settings'
import {formatUserLimit} from './SUserLimitTable'

const surface =
  'admin-card box-border max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-auto ' +
  'p-5 text-ui-text sm:p-6 [&::backdrop]:bg-black/55'

interface SUserLimitProps {
  readonly account: UsageAccount
  readonly busy: boolean
  readonly defaultLimit: number
  readonly error: string | null
  readonly onClose: () => void
  readonly onSave: (email: string, limit: UserLimit | null) => Promise<void>
}

export const SUserLimit = (props: SUserLimitProps) => {
  const titleId = createUniqueId()
  const [dialog, setDialog] = createSignal<HTMLDialogElement>()
  const applied = () => props.account.override ?? props.defaultLimit
  const [custom, setCustom] = createSignal('')
  const [unlimited, setUnlimited] = createSignal(false)

  onSettled(() => dialog()?.showModal())
  createEffect(
    () => [applied(), props.account.override] as const,
    ([limit]) => {
      setCustom(limit === 'unlimited' ? '' : String(limit))
      setUnlimited(limit === 'unlimited')
    },
  )

  const handleSubmit: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (event) => {
    event.preventDefault()
    if (unlimited()) {
      props.onSave(props.account.email, 'unlimited')
    } else if (custom().trim() !== '') {
      const value = dailyLimit.safeParse(Number(custom()))
      if (value.success) {
        props.onSave(props.account.email, value.data)
      }
    }
  }
  const handleRestore = () => props.onSave(props.account.email, null)
  const handleClose = () => props.onClose()
  const handleCancel = (event: Event) => {
    if (props.busy) {
      event.preventDefault()
    }
  }

  return (
    <dialog
      ref={setDialog}
      class={surface}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClose}
    >
      <header class="flex items-start justify-between gap-4">
        <div class="min-w-0">
          <h2 id={titleId} class="m-0 text-lg font-semibold">
            사용자 한도 편집
          </h2>
          <p class="mb-0 mt-1 text-sm text-ui-muted [overflow-wrap:anywhere]">
            {props.account.email}
          </p>
        </div>
        <form method="dialog">
          <button class="admin-secondary px-3 text-sm" type="submit" disabled={props.busy}>
            닫기
          </button>
        </form>
      </header>
      <p class="mb-4 mt-4 text-sm text-ui-muted" role="status">
        현재 사용 {formatPo(props.account.used)} · 한도 {formatUserLimit(applied())}
        {props.account.override === null ? ' (기본)' : ''}
      </p>
      <form onSubmit={handleSubmit} class="grid gap-3">
        <label class="grid gap-1 text-sm font-medium">
          이 사용자의 일일 한도 (PO)
          <input
            class="admin-input"
            type="number"
            min={0}
            max={MAXIMUM_DAILY_LIMIT}
            step={1}
            required
            value={custom()}
            disabled={props.busy || unlimited()}
            onInput={(event) => setCustom(event.currentTarget.value)}
          />
        </label>
        <label class="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={unlimited()}
            disabled={props.busy}
            onChange={(event) => setUnlimited(event.currentTarget.checked)}
          />
          일일 한도 무제한
        </label>
        <Show when={props.error}>
          {(error) => (
            <p class="m-0 text-sm font-medium text-ui-danger" role="alert">
              {error()}
            </p>
          )}
        </Show>
        <div class="flex flex-wrap gap-2">
          <button
            class="admin-secondary"
            type="button"
            onClick={handleRestore}
            disabled={props.busy || props.account.override === null}
          >
            기본 한도로 복구
          </button>
          <button class="admin-primary" type="submit" disabled={props.busy}>
            사용자 한도 저장
          </button>
        </div>
      </form>
    </dialog>
  )
}
