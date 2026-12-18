import {For, Show} from 'solid-js'
import {
  formatPo,
  USAGE_PAGE_SIZE,
  type UsagePage,
  type UserLimit,
} from '../companion/usage-settings'

interface SUserLimitTableProps {
  readonly busy: boolean
  readonly data: UsagePage
  readonly page: number
  readonly totalPages: number
  readonly onEdit: (email: string) => void
  readonly onPageChange: (page: number) => void
}

export const formatUserLimit = (limit: UserLimit): string =>
  limit === 'unlimited' ? '무제한' : `${limit.toLocaleString('ko-KR')} PO`

export const SUserLimitTable = (props: SUserLimitTableProps) => {
  const offset = () => (props.page - 1) * USAGE_PAGE_SIZE
  const handlePrevious = () => props.onPageChange(props.page - 1)
  const handleNext = () => props.onPageChange(props.page + 1)
  const cell = 'border-b border-b-solid border-ui-line px-2 py-3 sm:px-4'

  return (
    <>
      <table
        aria-labelledby="user-limit-title"
        aria-busy={props.busy ? 'true' : 'false'}
        class="w-full table-fixed border-collapse text-sm"
      >
        <thead class="bg-ui-field text-ui-muted">
          <tr>
            <th scope="col" class={`${cell} pl-4 text-left font-medium sm:pl-5`}>
              이메일
            </th>
            <th scope="col" class={`${cell} box-border w-16 text-right font-medium sm:w-28`}>
              사용량
            </th>
            <th scope="col" class={`${cell} box-border w-19 text-right font-medium sm:w-36`}>
              일일 한도
            </th>
            <th scope="col" class={`${cell} box-border w-17 text-right font-medium sm:w-24`}>
              <span class="sr-only">관리</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <For
            each={props.data.accounts}
            keyed={(account) => account.email}
            fallback={
              <tr>
                <td colspan={4} class="p-8 text-center text-ui-muted">
                  표시할 사용자가 없습니다.
                </td>
              </tr>
            }
          >
            {(account) => (
              <tr>
                <th
                  scope="row"
                  class={`${cell} pl-4 text-left font-medium [overflow-wrap:anywhere] sm:pl-5`}
                >
                  {account().email}
                </th>
                <td class={`${cell} text-right tabular-nums`}>{formatPo(account().used)}</td>
                <td class={`${cell} text-right tabular-nums`}>
                  {formatUserLimit(account().override ?? props.data.defaultLimit)}
                  <Show when={account().override === null}>
                    <span class="block text-xs text-ui-muted sm:ml-1 sm:inline">기본</span>
                  </Show>
                </td>
                <td class={`${cell} text-right`}>
                  <button
                    class="admin-secondary px-2 text-sm sm:px-3"
                    type="button"
                    aria-label={`${account().email} 한도 편집`}
                    disabled={props.busy}
                    onClick={() => props.onEdit(account().email)}
                  >
                    편집
                  </button>
                </td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
      <nav
        aria-label="사용자 목록 페이지"
        class="flex flex-wrap items-center justify-between gap-2 p-4 text-sm sm:px-5"
      >
        <p class="m-0 text-ui-muted tabular-nums" role="status">
          <Show when={props.data.accounts.length > 0} fallback="0명">
            {offset() + 1}–{offset() + props.data.accounts.length} / {props.data.total}명
          </Show>
        </p>
        <div class="flex items-center gap-2">
          <button
            class="admin-secondary px-3 text-sm"
            type="button"
            disabled={props.busy || props.page <= 1}
            onClick={handlePrevious}
          >
            이전
          </button>
          <span class="whitespace-nowrap text-ui-muted tabular-nums">
            {props.page} / {props.totalPages} 페이지
          </span>
          <button
            class="admin-secondary px-3 text-sm"
            type="button"
            disabled={props.busy || props.page >= props.totalPages}
            onClick={handleNext}
          >
            다음
          </button>
        </div>
      </nav>
    </>
  )
}
