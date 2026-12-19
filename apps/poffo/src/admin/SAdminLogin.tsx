import type {JSX} from '@solidjs/web'
import {createSignal, Show} from 'solid-js'

interface SAdminLoginProps {
  readonly busy: boolean
  readonly onRequestCode: (email: string) => Promise<{readonly notice?: string} | null>
  readonly onSignIn: (email: string, otp: string) => Promise<boolean>
}

export const SAdminLogin = (props: SAdminLoginProps) => {
  const [email, setEmail] = createSignal('')
  const [otp, setOtp] = createSignal('')
  const [sent, setSent] = createSignal(false)
  const [notice, setNotice] = createSignal<string | null>(null)
  const [requestingCode, setRequestingCode] = createSignal(false)
  const requestCode = async () => {
    if (props.busy || requestingCode()) {
      return
    }
    setRequestingCode(true)
    try {
      const result = await props.onRequestCode(email())
      if (result === null) {
        return
      }
      if (result.notice === undefined) {
        setOtp('')
      }
      setNotice(result.notice ?? null)
      setSent(true)
    } finally {
      setRequestingCode(false)
    }
  }

  const handleSubmit: JSX.EventHandler<HTMLFormElement, SubmitEvent> = async (event) => {
    event.preventDefault()
    if (sent()) {
      await props.onSignIn(email(), otp())
    } else {
      await requestCode()
    }
  }
  const handleChangeEmail = () => {
    setOtp('')
    setNotice(null)
    setSent(false)
  }

  return (
    <section class="admin-card box-border mx-auto w-full max-w-sm p-5 sm:p-7">
      <h1 class="m-0 text-2xl font-bold tracking-tight">관리자 로그인</h1>
      <form class="mt-6 grid gap-4" onSubmit={handleSubmit}>
        <Show
          when={sent()}
          fallback={
            <label class="grid gap-2 text-sm font-medium">
              관리자 이메일
              <input
                class="admin-input"
                type="email"
                autocomplete="email"
                required
                maxlength={254}
                disabled={props.busy}
                value={email()}
                onInput={(event) => setEmail(event.currentTarget.value)}
              />
            </label>
          }
        >
          <p class="m-0 break-all text-sm text-ui-muted">{email()}</p>
          <Show when={!requestingCode() && notice()}>
            {(message) => (
              <p class="m-0 text-sm text-ui-muted" role="status">
                {message()}
              </p>
            )}
          </Show>
          <label class="grid gap-2 text-sm font-medium">
            이메일 인증 코드
            <input
              class="admin-input"
              type="text"
              inputmode="numeric"
              autocomplete="one-time-code"
              pattern="[0-9]{6}"
              maxlength={6}
              required
              disabled={props.busy}
              value={otp()}
              onInput={(event) => setOtp(event.currentTarget.value)}
            />
          </label>
        </Show>
        <button
          class="admin-primary"
          type="submit"
          aria-busy={props.busy && (!sent() || !requestingCode()) ? 'true' : undefined}
          disabled={props.busy}
        >
          <span class="relative inline-block">
            {sent()
              ? props.busy && !requestingCode()
                ? '로그인 중…'
                : '로그인'
              : '인증 코드 받기'}
            <Show when={!sent() && requestingCode()}>
              <span
                aria-hidden="true"
                class="absolute inset-y-0 left-full my-auto ml-2 box-border size-4 animate-spin
                  rounded-full border-2 border-solid border-current border-r-transparent
                  motion-reduce:animate-none"
              />
            </Show>
          </span>
        </button>
        <Show when={!sent() || requestingCode()}>
          <span role="status" class="sr-only">
            {requestingCode() ? '인증 코드 요청 중…' : ''}
          </span>
        </Show>
        <Show when={sent()}>
          <div class="grid grid-cols-2 gap-2">
            <button
              class="admin-secondary"
              type="button"
              onClick={requestCode}
              aria-busy={requestingCode() ? 'true' : undefined}
              disabled={props.busy}
            >
              {requestingCode() ? '요청 중…' : '코드 다시 받기'}
            </button>
            <button
              class="admin-secondary"
              type="button"
              onClick={handleChangeEmail}
              disabled={props.busy}
            >
              이메일 바꾸기
            </button>
          </div>
        </Show>
      </form>
    </section>
  )
}
