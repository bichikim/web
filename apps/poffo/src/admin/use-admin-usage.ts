import {createEffect, createSignal, onCleanup} from 'solid-js'
import {
  USAGE_PAGE_SIZE,
  type UsagePage,
  usagePage,
  usageSettings,
  type UserLimit,
} from '../companion/usage-settings'

const USAGE_PATH = '/api/v1/admin/usage'
const NOT_FOUND = 404

interface UsageQuery {
  readonly page: number
  readonly search: string
}

type UsageAction =
  | {readonly action: 'default'; readonly limit: number}
  | {readonly action: 'user'; readonly email: string; readonly limit: UserLimit | null}

const firstPage: UsageQuery = {page: 1, search: ''}

const fetchPage = async ({page, search}: UsageQuery, signal: AbortSignal) => {
  const params = new URLSearchParams({page: String(page)})
  if (search !== '') {
    params.set('q', search)
  }
  const response = await fetch(`${USAGE_PATH}?${params}`, {signal})
  if (!response.ok) {
    throw new Error('Usage list request failed')
  }
  return usagePage.parse(await response.json())
}

export const useAdminUsage = () => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  const [state, setState] = createSignal<UsagePage | null>(null)
  const [query, setQuery] = createSignal(firstPage)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string | null>(null)
  const totalPages = () => Math.max(1, Math.ceil((state()?.total ?? 0) / USAGE_PAGE_SIZE))

  const run = async (task: () => Promise<void>, failure: string) => {
    if (busy()) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch {
      if (!controller.signal.aborted) {
        setError(failure)
      }
    } finally {
      setBusy(false)
    }
  }

  const load = (target: UsageQuery) =>
    run(async () => {
      const result = await fetchPage(target, controller.signal)
      const page = Math.min(target.page, Math.max(1, Math.ceil(result.total / USAGE_PAGE_SIZE)))
      setState(
        page === target.page ? result : await fetchPage({...target, page}, controller.signal),
      )
      setQuery({...target, page})
    }, '사용자 목록을 불러오지 못했습니다. 다시 시도해 주세요.')

  const save = (input: UsageAction) =>
    run(async () => {
      const response = await fetch(USAGE_PATH, {
        body: JSON.stringify(input),
        headers: {'Content-Type': 'application/json'},
        method: 'POST',
        signal: controller.signal,
      })
      if (response.status === NOT_FOUND) {
        setError('인증을 마친 사용자를 찾을 수 없습니다.')
        return
      }
      if (!response.ok) {
        throw new Error('Usage save request failed')
      }
      const {account, defaultLimit} = usageSettings.parse(await response.json())
      setState((previous) => {
        if (previous === null) {
          return previous
        }
        return {
          ...previous,
          accounts:
            account === null
              ? previous.accounts
              : previous.accounts.map((entry) => (entry.email === account.email ? account : entry)),
          defaultLimit,
        }
      })
    }, '한도를 저장하지 못했습니다. 다시 시도해 주세요.')

  const refresh = () => load(query())
  createEffect(
    () => null,
    () => {
      refresh()
    },
  )

  return {
    busy,
    clearError: () => setError(null),
    error,
    goToPage: (page: number) => load({...query(), page}),
    page: () => query().page,
    refresh,
    saveDefault: (limit: number) => save({action: 'default', limit}),
    saveUser: (email: string, limit: UserLimit | null) => save({action: 'user', email, limit}),
    search: (search: string) => load({page: 1, search: search.trim()}),
    state,
    totalPages,
  }
}
