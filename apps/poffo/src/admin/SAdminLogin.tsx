import type {JSX} from '@solidjs/web'
import {createSignal, Show} from 'solid-js'

interface SAdminLoginProps {
  readonly busy: boolean
  readonly onRequestCode: (email: string) => Promise<boolean>
  readonly onSignIn: (email: string, otp: string) => Promise<boolean>
}

export const SAdminLogin = (props: SAdminLoginProps) => {
  const [email, setEmail] = createSignal('')
  const [otp, setOtp] = createSignal('')
  const [sent, setSent] = createSignal(false)

  const handleSubmit: JSX.EventHandler<HTMLFormElement, SubmitEvent> = async (event) => {
    event.preventDefault()
    if (sent()) {
      await props.onSignIn(email(), otp())
    } else if (await props.onRequestCode(email())) {
      setSent(true)
    }
  }
  const handleChangeEmail = () => {
    setOtp('')
    setSent(false)
  }

  return (
    <section class="box-border mx-auto w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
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
          <p class="m-0 break-all text-sm text-slate-600">{email()}</p>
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
        <button class="admin-primary" type="submit" disabled={props.busy}>
          {sent() ? '로그인' : '인증 코드 받기'}
        </button>
        <Show when={sent()}>
          <button
            class="admin-secondary"
            type="button"
            onClick={handleChangeEmail}
            disabled={props.busy}
          >
            이메일 바꾸기
          </button>
        </Show>
      </form>
    </section>
  )
}
