import {createEffect, createSignal} from 'solid-js'
import {
  adminModelSettings,
  type AdminModelSettings,
  type CompanionModel,
} from '../companion/model-settings'

const MODEL_PATH = '/api/v1/admin/model'
const STATUS = {forbidden: 403, limited: 429, ok: 200, unauthorized: 401} as const

interface ReadyScreen {
  readonly kind: 'ready'
  readonly settings: AdminModelSettings
}

interface SessionScreen {
  readonly kind: 'loading' | 'sign-in' | 'denied' | 'unavailable'
}

type Screen = ReadyScreen | SessionScreen

class RequestError extends Error {}

const post = (path: string, body: Record<string, unknown>) =>
  fetch(path, {
    body: JSON.stringify(body),
    headers: {'Content-Type': 'application/json'},
    method: 'POST',
  })

const confirm = (response: Response, fallback: string) => {
  if (response.status === STATUS.limited) {
    throw new RequestError('요청이 많습니다. 잠시 후 다시 시도해 주세요.')
  }
  if (!response.ok) {
    throw new RequestError(fallback)
  }
}

const readScreen = async (response: Response): Promise<Screen> => {
  switch (response.status) {
    case STATUS.unauthorized:
      return {kind: 'sign-in'}
    case STATUS.forbidden:
      return {kind: 'denied'}
    case STATUS.ok:
      return {kind: 'ready', settings: adminModelSettings.parse(await response.json())}
    default:
      return {kind: 'unavailable'}
  }
}

export const useAdminModel = () => {
  const [screen, setScreen] = createSignal<Screen>({kind: 'loading'})
  const [busy, setBusy] = createSignal(false)
  const [feedback, setFeedback] = createSignal<string | null>(null)

  const refresh = async () => {
    setScreen({kind: 'loading'})
    try {
      setScreen(await readScreen(await fetch(MODEL_PATH)))
    } catch {
      setScreen({kind: 'unavailable'})
    }
  }
  createEffect(
    () => null,
    () => {
      refresh()
    },
  )

  const run = async (action: () => Promise<void>) => {
    if (busy()) {
      return false
    }
    setBusy(true)
    setFeedback(null)
    try {
      await action()
      return true
    } catch (error) {
      setFeedback(
        error instanceof RequestError ? error.message : '연결을 확인하고 다시 시도해 주세요.',
      )
      return false
    } finally {
      setBusy(false)
    }
  }

  const requestCode = (email: string) =>
    run(async () => {
      const response = await post('/api/v1/auth/code', {email: email.trim()})
      confirm(response, '인증 코드를 보내지 못했습니다.')
    })

  const signIn = (email: string, otp: string) =>
    run(async () => {
      const response = await post('/api/v1/auth/sign-in', {email: email.trim(), otp: otp.trim()})
      const fallback =
        response.status === STATUS.unauthorized
          ? '인증 코드가 올바르지 않거나 만료되었습니다.'
          : '로그인하지 못했습니다.'
      confirm(response, fallback)
      await refresh()
    })

  const signOut = () =>
    run(async () => {
      confirm(await post('/api/v1/auth/sign-out', {}), '로그아웃하지 못했습니다.')
      setScreen({kind: 'sign-in'})
    })

  const save = async (priority: ReadonlyArray<CompanionModel> | null) => {
    const saved = await run(async () => {
      const response = await post(MODEL_PATH, {priority})
      if (response.status !== STATUS.unauthorized && response.status !== STATUS.forbidden) {
        confirm(response, '모델을 적용하지 못했습니다. 제공자와 모델 ID를 확인해 주세요.')
      }
      setScreen(await readScreen(response))
    })
    const current = screen()
    return saved && current.kind === 'ready' ? current.settings : null
  }

  return {busy, feedback, refresh, requestCode, save, screen, signIn, signOut}
}
