import type {JSX} from '@solidjs/web'
import {createEffect, createSignal, Show} from 'solid-js'
import {dailyLimit, MAXIMUM_DAILY_LIMIT} from '../companion/usage-settings'
import {SUserLimit} from './SUserLimit'
import {useAdminUsage} from './use-admin-usage'

const card =
  'min-w-0 rounded-2xl border border-solid border-slate-200 bg-white p-5 shadow-sm sm:p-7'

export const SAdminUsage = () => {
  const usage = useAdminUsage()
  const [limit, setLimit] = createSignal('')
  const [email, setEmail] = createSignal('')
  createEffect(
    () => usage.state()?.defaultLimit,
    (value) => {
      setLimit(value === undefined ? '' : String(value))
    },
  )
  const handleDefault: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (event) => {
    event.preventDefault()
    const value = dailyLimit.safeParse(Number(limit()))
    if (limit().trim() !== '' && value.success) {
      usage.saveDefault(value.data)
    }
  }
  const handleLookup: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (event) => {
    event.preventDefault()
    usage.lookup(email())
  }

  return (
    <>
      <h1 class="m-0 text-2xl font-bold tracking-tight sm:text-3xl">대화 사용량</h1>
      <Show
        when={usage.state()}
        fallback={
          <Show when={!usage.busy()} fallback={<p role="status">사용량 확인 중…</p>}>
            <button
              class="admin-secondary justify-self-start"
              type="button"
              onClick={usage.refresh}
            >
              다시 시도
            </button>
          </Show>
        }
      >
        {(settings) => (
          <div class="grid items-start gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <section class={card}>
              <h2 class="m-0 text-lg font-semibold">모든 사용자의 기본값</h2>
              <p class="mb-0 mt-1 text-sm text-slate-600" aria-live="polite">
                현재 기본 한도 {settings().defaultLimit}회
              </p>
              <form onSubmit={handleDefault} class="mt-4 grid gap-3">
                <label class="grid gap-1 text-sm font-medium">
                  기본 일일 한도
                  <input
                    class="admin-input"
                    type="number"
                    min={0}
                    max={MAXIMUM_DAILY_LIMIT}
                    step={1}
                    required
                    value={limit()}
                    disabled={usage.busy()}
                    onInput={(event) => setLimit(event.currentTarget.value)}
                  />
                </label>
                <button class="admin-primary" type="submit" disabled={usage.busy()}>
                  기본 한도 저장
                </button>
              </form>
            </section>
            <section class={card}>
              <h2 class="m-0 text-lg font-semibold">사용자별 한도</h2>
              <form
                onSubmit={handleLookup}
                class="my-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
              >
                <label class="grid gap-1 text-sm font-medium">
                  사용자 이메일
                  <input
                    class="admin-input"
                    type="email"
                    required
                    value={email()}
                    disabled={usage.busy()}
                    onInput={(event) => setEmail(event.currentTarget.value)}
                  />
                </label>
                <button class="admin-secondary" type="submit" disabled={usage.busy()}>
                  사용자 찾기
                </button>
              </form>
              <Show when={settings().account}>
                {(account) => (
                  <SUserLimit
                    account={account()}
                    busy={usage.busy()}
                    defaultLimit={settings().defaultLimit}
                    onSave={usage.saveUser}
                  />
                )}
              </Show>
            </section>
          </div>
        )}
      </Show>
      <Show when={usage.error()}>
        {(error) => (
          <p class="m-0 text-sm font-medium text-red-800" role="alert">
            {error()}
          </p>
        )}
      </Show>
    </>
  )
}
