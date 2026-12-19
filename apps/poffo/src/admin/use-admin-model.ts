import {createEffect, createSignal} from 'solid-js'
import {z} from 'zod'
import {
  adminModelSettings,
  type AdminModelSettings,
  type AdminModelUpdate,
  type CompanionModel,
} from '../companion/model-settings'
import type {CloudCompactionPolicy} from '../companion/compaction-policy'
import {otpDeliveryNotice, otpVerificationNotice} from '../companion/otp-feedback'
import type {VoiceSettings} from '../companion/voice-settings'

const MODEL_PATH = '/api/v1/admin/model'
const STATUS = {forbidden: 403, limited: 429, ok: 200, unauthorized: 401} as const
const codeDelivery = z.object({reason: z.enum(['recent_code', 'delivery_pending', 'queued'])})
const unmeteredModel = z.object({error: z.literal('unmetered_model')})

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

  const run = async <Result>(action: () => Promise<Result>): Promise<Result | null> => {
    if (busy()) {
      return null
    }
    setBusy(true)
    setFeedback(null)
    try {
      return await action()
    } catch (error) {
      setFeedback(
        error instanceof RequestError ? error.message : '연결을 확인하고 다시 시도해 주세요.',
      )
      return null
    } finally {
      setBusy(false)
    }
  }

  const requestCode = (email: string) =>
    run(async () => {
      const response = await post('/api/v1/auth/code', {email: email.trim()})
      if (response.status === STATUS.limited) {
        const reason = codeDelivery.safeParse(await response.json().catch(() => undefined)).data
          ?.reason
        return {notice: otpDeliveryNotice(reason ?? 'limit', response.headers.get('Retry-After'))}
      }
      confirm(response, '인증 코드를 보내지 못했습니다.')
      return {}
    })

  const signIn = async (email: string, otp: string) => {
    const result = await run(async () => {
      const response = await post('/api/v1/auth/sign-in', {email: email.trim(), otp: otp.trim()})
      if (response.status === STATUS.limited) {
        throw new RequestError(otpVerificationNotice(response.headers.get('Retry-After')))
      }
      const fallback =
        response.status === STATUS.unauthorized
          ? '인증 코드가 올바르지 않거나 만료되었습니다.'
          : '로그인하지 못했습니다.'
      confirm(response, fallback)
      await refresh()
    })
    return result !== null
  }

  const signOut = () =>
    run(async () => {
      confirm(await post('/api/v1/auth/sign-out', {}), '로그아웃하지 못했습니다.')
      setScreen({kind: 'sign-in'})
    })

  const saveSettings = async (update: AdminModelUpdate) => {
    const saved = await run(async () => {
      const response = await post(MODEL_PATH, update)
      if (response.status !== STATUS.unauthorized && response.status !== STATUS.forbidden) {
        if (
          !response.ok &&
          unmeteredModel.safeParse(
            await response
              .clone()
              .json()
              .catch(() => undefined),
          ).success
        ) {
          throw new RequestError(
            'PO를 계산할 수 없는 모델이 있어요. OpenAI 직접 연결은 gpt-6-luna를 선택해 주세요.',
          )
        }
        confirm(
          response,
          'voice' in update
            ? '음성 설정을 적용하지 못했습니다.'
            : 'compaction' in update
              ? '압축 기준을 적용하지 못했습니다.'
              : '모델을 적용하지 못했습니다. 제공자와 모델 ID를 확인해 주세요.',
        )
      }
      setScreen(await readScreen(response))
    })
    const current = screen()
    return saved !== null && current.kind === 'ready' ? current.settings : null
  }

  const save = (priority: ReadonlyArray<CompanionModel> | null) =>
    saveSettings({priority: priority === null ? null : [...priority]})
  const saveCompaction = (compaction: CloudCompactionPolicy | null) => saveSettings({compaction})
  const saveVoice = (voice: VoiceSettings) => saveSettings({voice})

  return {
    busy,
    feedback,
    refresh,
    requestCode,
    save,
    saveCompaction,
    saveVoice,
    screen,
    signIn,
    signOut,
  }
}
