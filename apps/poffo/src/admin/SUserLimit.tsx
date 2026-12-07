import type {JSX} from '@solidjs/web'
import {createEffect, createSignal} from 'solid-js'
import {
  dailyLimit,
  MAXIMUM_DAILY_LIMIT,
  type UsageAccount,
  type UserLimit,
} from '../companion/usage-settings'

interface SUserLimitProps {
  readonly account: UsageAccount
  readonly busy: boolean
  readonly defaultLimit: number
  readonly onSave: (email: string, limit: UserLimit | null) => Promise<boolean>
}

export const SUserLimit = (props: SUserLimitProps) => {
  const applied = () => props.account.override ?? props.defaultLimit
  const [custom, setCustom] = createSignal('')
  const [unlimited, setUnlimited] = createSignal(false)
  createEffect(applied, (limit) => {
    setCustom(limit === 'unlimited' ? '' : String(limit))
    setUnlimited(limit === 'unlimited')
  })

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
  const restoreDefault = () => props.onSave(props.account.email, null)

  return (
    <section class="grid min-w-0 gap-3 border-t border-t-solid border-slate-200 pt-4">
      <h3 class="m-0 break-all font-semibold">{props.account.email}</h3>
      <p class="m-0 text-sm text-slate-700" aria-live="polite">
        현재 사용 {props.account.used}회 · 한도{' '}
        {applied() === 'unlimited' ? '무제한' : `${applied()}회`}
        {props.account.override === null ? ' (기본)' : ''}
      </p>
      <form onSubmit={handleSubmit} class="grid gap-3">
        <label class="grid gap-1 text-sm font-medium">
          이 사용자의 일일 한도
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
        <div class="flex flex-wrap gap-2">
          <button class="admin-primary" type="submit" disabled={props.busy}>
            사용자 한도 저장
          </button>
          <button
            class="admin-secondary"
            type="button"
            onClick={restoreDefault}
            disabled={props.busy || props.account.override === null}
          >
            기본 한도로 복구
          </button>
        </div>
      </form>
    </section>
  )
}
