import type {JSX} from '@solidjs/web'
import {createEffect, createSignal, Show} from 'solid-js'
import {
  dailyLimit,
  MAXIMUM_DAILY_LIMIT,
  MAXIMUM_USAGE_SEARCH_LENGTH,
} from '../companion/usage-settings'
import {SUserLimit} from './SUserLimit'
import {SUserLimitTable} from './SUserLimitTable'
import {useAdminUsage} from './use-admin-usage'

export const SAdminUsage = () => {
  const usage = useAdminUsage()
  const [limit, setLimit] = createSignal('')
  const [email, setEmail] = createSignal('')
  const [editing, setEditing] = createSignal<string | null>(null)
  const selected = () => usage.state()?.accounts.find((account) => account.email === editing())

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
  const handleSearch: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (event) => {
    event.preventDefault()
    usage.search(email())
  }
  const handleEdit = (address: string) => {
    usage.clearError()
    setEditing(address)
  }
  const handleClose = () => {
    setEditing(null)
    usage.clearError()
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
          <>
            <section class="admin-card p-4 sm:p-5" aria-labelledby="default-limit-title">
              <form class="flex flex-wrap items-end gap-x-4 gap-y-3" onSubmit={handleDefault}>
                <div class="mr-auto">
                  <h2 id="default-limit-title" class="m-0 text-lg font-semibold">
                    기본 일일 한도
                  </h2>
                  <p class="mb-0 mt-1 text-sm text-ui-muted" aria-live="polite">
                    현재 기본 한도 {settings().defaultLimit} PO
                  </p>
                </div>
                <label class="grid gap-1 text-sm font-medium">
                  변경할 기본 한도 (PO)
                  <input
                    class="admin-input w-32"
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
            <section class="admin-card min-w-0" aria-labelledby="user-limit-title">
              <div class="flex flex-wrap items-end justify-between gap-3 p-4 sm:p-5">
                <h2 id="user-limit-title" class="m-0 self-center text-lg font-semibold">
                  사용자별 한도
                </h2>
                <form
                  class="flex min-w-0 flex-1 items-end gap-2 sm:max-w-sm"
                  onSubmit={handleSearch}
                >
                  <label class="grid min-w-0 flex-1 gap-1 text-sm font-medium">
                    이메일 검색
                    <input
                      class="admin-input"
                      type="search"
                      maxlength={MAXIMUM_USAGE_SEARCH_LENGTH}
                      value={email()}
                      onInput={(event) => setEmail(event.currentTarget.value)}
                    />
                  </label>
                  <button class="admin-secondary" type="submit" disabled={usage.busy()}>
                    검색
                  </button>
                </form>
              </div>
              <SUserLimitTable
                busy={usage.busy()}
                data={settings()}
                page={usage.page()}
                totalPages={usage.totalPages()}
                onEdit={handleEdit}
                onPageChange={usage.goToPage}
              />
            </section>
            <Show when={selected()}>
              {(account) => (
                <SUserLimit
                  account={account()}
                  busy={usage.busy()}
                  defaultLimit={settings().defaultLimit}
                  error={usage.error()}
                  onClose={handleClose}
                  onSave={usage.saveUser}
                />
              )}
            </Show>
          </>
        )}
      </Show>
      <Show when={editing() === null && usage.error()}>
        {(error) => (
          <p class="m-0 text-sm font-medium text-ui-danger" role="alert">
            {error()}
          </p>
        )}
      </Show>
    </>
  )
}
