import {createSignal, type JSX, Match, onMount, Show, Switch} from 'solid-js'
import {cloudAccount, cloudError} from '../features/conversation'

interface SCloudAccountProps {
  readonly onSessionChange?: () => void
}

export const SCloudAccount = (props: SCloudAccountProps) => {
  const [email, setEmail] = createSignal('')
  const [otp, setOtp] = createSignal('')
  const [state, setState] = createSignal<'email' | 'code' | 'signed-in'>('email')
  const [error, setError] = createSignal<string | null>(null)
  const [busy, setBusy] = createSignal(false)
  onMount(() => {
    cloudAccount
      .signedIn()
      .then((signedIn) => {
        if (signedIn) {
          setState('signed-in')
        }
      })
      .catch((cause: unknown) => setError(cloudError(cause)))
  })
  const run = async (operation: () => Promise<void>, next: ReturnType<typeof state>) => {
    if (busy()) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      await operation()
      setState(next)
      setOtp('')
    } catch (cause) {
      setError(cloudError(cause))
    } finally {
      setBusy(false)
    }
  }
  const handleEmail: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (event) => {
    event.preventDefault()
    const address = email()
    return run(() => cloudAccount.requestCode(address), 'code')
  }
  const handleCode: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (event) => {
    event.preventDefault()
    const value = otp()
    const address = email()
    const onSessionChange = props.onSessionChange
    return run(async () => {
      await cloudAccount.signIn(address, value)
      onSessionChange?.()
    }, 'signed-in')
  }
  const handleSignOut = () => {
    const onSessionChange = props.onSessionChange
    return run(async () => {
      await cloudAccount.signOut()
      onSessionChange?.()
    }, 'email')
  }
  return (
    <div class="grid gap-3 text-sm">
      <Switch>
        <Match when={state() === 'email'}>
          <form class="grid gap-2" onSubmit={handleEmail}>
            <label class="grid gap-1.5">
              <span>컴페니언 계정 이메일</span>
              <input
                class="companion-field"
                type="email"
                required
                autocomplete="email"
                maxlength={254}
                value={email()}
                onInput={(event) => setEmail(event.currentTarget.value)}
              />
            </label>
            <button
              type="submit"
              disabled={busy()}
              class="companion-button bg-emerald-950 text-white border-0"
            >
              인증 코드 받기
            </button>
          </form>
        </Match>
        <Match when={state() === 'code'}>
          <form class="grid gap-2" onSubmit={handleCode}>
            <label class="grid gap-1.5">
              <span>이메일 인증 코드</span>
              <input
                class="companion-field"
                type="text"
                required
                value={otp()}
                maxlength={6}
                inputmode="numeric"
                pattern="[0-9]{6}"
                autocomplete="one-time-code"
                onInput={(event) => setOtp(event.currentTarget.value)}
              />
            </label>
            <button
              type="submit"
              disabled={busy()}
              class="companion-button bg-emerald-950 text-white border-0"
            >
              로그인
            </button>
            <button
              type="button"
              disabled={busy()}
              class="companion-button text-emerald-950"
              onClick={() => setState('email')}
            >
              이메일 다시 입력
            </button>
          </form>
        </Match>
        <Match when={state() === 'signed-in'}>
          <button
            type="button"
            disabled={busy()}
            class="companion-button border-stone-300"
            onClick={handleSignOut}
          >
            로그아웃
          </button>
        </Match>
      </Switch>
      <Show when={error()}>
        {(message) => (
          <p role="alert" class="m-0 text-red-800">
            {message()}
          </p>
        )}
      </Show>
    </div>
  )
}
