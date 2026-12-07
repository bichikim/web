import {createEffect, createSignal} from 'solid-js'
import {type UsageSettings, usageSettings, type UserLimit} from '../companion/usage-settings'

const USAGE_PATH = '/api/v1/admin/usage'
const NOT_FOUND = 404

type UsageAction =
  | {readonly action: 'default'; readonly limit: number}
  | {readonly action: 'lookup'; readonly email: string}
  | {readonly action: 'user'; readonly email: string; readonly limit: UserLimit | null}

export const useAdminUsage = () => {
  const [state, setState] = createSignal<UsageSettings | null>(null)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string | null>(null)

  const run = async (input?: UsageAction) => {
    if (busy()) {
      return false
    }
    setBusy(true)
    setError(null)
    if (input?.action === 'lookup') {
      setState((previous) => (previous === null ? null : {...previous, account: null}))
    }
    try {
      const response = await fetch(
        USAGE_PATH,
        input === undefined
          ? undefined
          : {
              body: JSON.stringify(input),
              headers: {'Content-Type': 'application/json'},
              method: 'POST',
            },
      )
      if (response.status === NOT_FOUND) {
        setError('인증을 마친 사용자를 찾을 수 없습니다.')
        return false
      }
      if (!response.ok) {
        throw new Error('Usage request failed')
      }
      const current = usageSettings.parse(await response.json())
      setState((previous) =>
        input?.action === 'default' ? {...current, account: previous?.account ?? null} : current,
      )
      return true
    } catch {
      setError('사용량 설정을 처리하지 못했습니다. 다시 시도해 주세요.')
      return false
    } finally {
      setBusy(false)
    }
  }
  createEffect(
    () => null,
    () => {
      run()
    },
  )

  return {
    busy,
    error,
    lookup: (email: string) => run({action: 'lookup', email}),
    refresh: () => run(),
    saveDefault: (limit: number) => run({action: 'default', limit}),
    saveUser: (email: string, limit: UserLimit | null) => run({action: 'user', email, limit}),
    state,
  }
}
