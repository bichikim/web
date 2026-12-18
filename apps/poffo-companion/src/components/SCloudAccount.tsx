import {createResource, createSignal, type JSX, Match, Show, Switch, useContext} from 'solid-js'
import {
  cloudAccount,
  type CloudAccountProfile,
  cloudError,
  type useCloudAccount,
} from '../features/conversation'
import {SettingsNavigationContext} from '../features/settings-navigation'
import {HSettingsScope} from './controls/HSettingsScope'
import {SButton} from './controls/SButton'
import {SSettingsLink} from './controls/SSettingsLink'
import {SCodeRequestForm} from './account/SCodeRequestForm'
import {SAccountMemories} from './account/SAccountMemories'
import {formatPo} from '../../../poffo/src/companion/usage-settings'

type AccountAction = 'request-code' | 'sign-in' | 'sign-out'
const SECONDS_PER_MINUTE = 60

const codeDeliveryNotice = (delivery: Awaited<ReturnType<typeof cloudAccount.requestCode>>) => {
  if (delivery === undefined || delivery.status === 'sent') {
    return null
  }
  const seconds = Number(delivery.retryAfter)
  const delay =
    seconds < SECONDS_PER_MINUTE ? `${seconds}초` : `${Math.ceil(seconds / SECONDS_PER_MINUTE)}분`
  const wait =
    Number.isSafeInteger(seconds) && seconds > 0 ? ` ${delay} 후 다시 요청할 수 있어요.` : ''
  switch (delivery.status) {
    case 'recent_code':
      return `이미 보낸 인증 코드를 입력해 주세요.${wait}`
    case 'delivery_pending':
      return `인증 코드를 보내는 중이에요. 이메일을 확인해 주세요.${wait}`
    case 'limit':
      return `발송 한도에 도달했어요. 받은 코드가 있으면 입력해 주세요.${wait}`
  }
}

interface SCloudAccountProps {
  readonly account: ReturnType<typeof useCloudAccount>
  readonly replyPending: boolean
  readonly onSessionChange?: (() => void) | undefined
}

interface SSignedInAccountProps {
  readonly busy: boolean
  readonly email: string | null
  readonly po?: CloudAccountProfile['po']
  readonly poFailed: boolean
  readonly poPending: boolean
  readonly onAccessRequired: (reason: 'login' | 'preview-access') => void
  readonly onRefreshPo: () => void
  readonly onSignOut: () => void
}

const formatRemainingPo = (remaining: number | null) =>
  remaining === null ? '무제한' : formatPo(remaining)

const SSignedInAccount = (props: SSignedInAccountProps) => {
  const navigation = useContext(SettingsNavigationContext)
  const [showMemories, setShowMemories] = createSignal(false)
  const memories = {label: '장기기억', onBack: () => setShowMemories(false), options: []}
  const openMemories = () => {
    const show = () => setShowMemories(true)
    return navigation?.navigate([...navigation.path(), memories], show) ?? show()
  }
  const profile = (
    <>
      <Show when={props.email} fallback={<p class="m-0 text-ui-muted">로그인됨</p>}>
        {(address) => (
          <dl class="m-0 grid min-w-0 gap-1">
            <dt class="text-xs text-ui-muted">이메일</dt>
            <dd class="m-0 break-all font-medium text-ui-text">{address()}</dd>
          </dl>
        )}
      </Show>
      <dl class="m-0 grid min-w-0 gap-1">
        <dt class="text-xs text-ui-muted">남은 PO</dt>
        <dd class="m-0 font-medium tabular-nums text-ui-text" aria-live="polite">
          <Show
            when={props.po}
            fallback={props.poPending ? '확인 중…' : '잔액을 불러오지 못했어요.'}
          >
            {(balance) => <span>{formatRemainingPo(balance().remaining)}</span>}
          </Show>
        </dd>
        <Show when={props.poFailed && !props.poPending}>
          <dd class="m-0 flex flex-wrap items-center gap-2">
            <Show when={props.po}>
              <span class="text-xs text-ui-muted">마지막 확인 잔액</span>
            </Show>
            <SButton onClick={props.onRefreshPo} variant="secondary">
              PO 다시 확인
            </SButton>
          </dd>
        </Show>
      </dl>
      <SSettingsLink label="장기기억" onSelect={openMemories} />
      <SButton
        variant="secondary"
        pending={props.busy}
        pendingLabel="로그아웃 중…"
        onClick={props.onSignOut}
      >
        로그아웃
      </SButton>
    </>
  )
  return (
    <HSettingsScope active={showMemories()} segment={memories}>
      <Show when={showMemories()} fallback={profile}>
        <SAccountMemories onAccessRequired={props.onAccessRequired} />
      </Show>
    </HSettingsScope>
  )
}

const SPreviewAccess = (props: {readonly onRetry: () => void}) => (
  <>
    <p class="m-0 text-ui-danger" role="alert">
      {cloudError('preview-access')}
    </p>
    <SButton onClick={props.onRetry}>접속 다시 확인</SButton>
  </>
)

const SAccountUnavailable = (props: {readonly message: string; readonly onRetry: () => void}) => (
  <>
    <p class="m-0 text-ui-danger" role="alert">
      {props.message}
    </p>
    <SButton onClick={props.onRetry}>로그인 상태 다시 확인</SButton>
  </>
)

const requireAccess = (
  account: SCloudAccountProps['account'],
  reason: 'login' | 'preview-access',
) => {
  if (reason === 'login') {
    account.requireLogin()
  } else {
    account.requirePreviewAccess()
  }
}

interface SCodeVerifyFormProps {
  readonly busy: boolean
  readonly code: string
  readonly notice: string | null
  readonly requesting: boolean
  readonly signingIn: boolean
  readonly onCode: (value: string) => void
  readonly onEditEmail: () => void
  readonly onRequest: () => void
  readonly onSubmit: JSX.EventHandler<HTMLFormElement, SubmitEvent>
}

const SCodeVerifyForm = (props: SCodeVerifyFormProps) => (
  <form class="grid gap-2" onSubmit={(event) => props.onSubmit(event)}>
    <Show when={props.notice}>
      {(message) => (
        <p class="m-0 text-ui-muted" role="status">
          {message()}
        </p>
      )}
    </Show>
    <label class="grid gap-1.5">
      <span>이메일 인증 코드</span>
      <input
        class="companion-field"
        type="text"
        required
        disabled={props.busy}
        value={props.code}
        maxlength={6}
        inputmode="numeric"
        pattern="[0-9]{6}"
        autocomplete="one-time-code"
        onInput={(event) => props.onCode(event.currentTarget.value)}
      />
    </label>
    <SButton type="submit" variant="primary" pending={props.signingIn} pendingLabel="로그인 중…">
      로그인
    </SButton>
    <SButton
      disabled={props.busy}
      pending={props.requesting}
      pendingLabel="인증 코드 요청 중…"
      onClick={props.onRequest}
    >
      인증 코드 다시 받기
    </SButton>
    <SButton disabled={props.busy} onClick={props.onEditEmail}>
      이메일 다시 입력
    </SButton>
  </form>
)

const accountError = (account: ReturnType<typeof useCloudAccount>) => {
  const state = account.state()
  return state.status === 'unavailable' ? state.message : undefined
}

const activeProfile = (account: ReturnType<typeof useCloudAccount>) => {
  const state = account.state()
  return state.status === 'signed-in' ? state.profile : undefined
}

const readBalance = async (
  account: ReturnType<typeof useCloudAccount>,
  expected: CloudAccountProfile,
) => {
  try {
    const current = await cloudAccount.current()
    if (activeProfile(account) !== expected) {
      return undefined
    }
    if (current === null) {
      account.setProfile(null)
      return undefined
    }
    return current.po
  } catch (cause) {
    if (activeProfile(account) === expected) {
      if (cause === 'session-expired' || cause === 'login') {
        account.requireLogin()
      } else if (cause === 'preview-access') {
        account.requirePreviewAccess()
      }
    }
    return undefined
  }
}

interface AccountBalance {
  readonly balance: CloudAccountProfile['po']
  readonly failed: boolean
  readonly profile: CloudAccountProfile
}

const useAccountBalance = (props: SCloudAccountProps) => {
  const signedInAccount = () => activeProfile(props.account)
  const poSource = () => (props.replyPending ? undefined : signedInAccount())
  const [po, {refetch: refreshPo}] = createResource<AccountBalance, CloudAccountProfile>(
    poSource,
    async (profile, {value}) => {
      const checked = await readBalance(props.account, profile)
      const last = value?.profile === profile ? value.balance : profile.po
      return {balance: checked ?? last, failed: checked === undefined, profile}
    },
  )
  const balance = () => (po.latest?.profile === signedInAccount() ? po.latest : undefined)
  return {balance, poPending: () => po.loading || props.replyPending, refreshPo, signedInAccount}
}

export const SCloudAccount = (props: SCloudAccountProps) => {
  const [email, setEmail] = createSignal('')
  const [otp, setOtp] = createSignal('')
  const [step, setStep] = createSignal<'email' | 'code'>('email')
  const [error, setError] = createSignal<string | null>(null)
  const [codeNotice, setCodeNotice] = createSignal<string | null>(null)
  const [pending, setPending] = createSignal<AccountAction | null>(null)
  const busy = () => pending() !== null
  const {balance, poPending, refreshPo, signedInAccount} = useAccountBalance(props)
  const run = async (
    action: AccountAction,
    operation: () => Promise<void>,
    next: ReturnType<typeof step>,
  ) => {
    if (busy()) {
      return
    }
    setPending(action)
    setError(null)
    try {
      await operation()
      setStep(next)
      if (action !== 'request-code') {
        setOtp('')
      }
    } catch (cause) {
      if (cause === 'preview-access') {
        props.account.requirePreviewAccess()
      } else {
        setError(cloudError(cause))
      }
    } finally {
      setPending(null)
    }
  }
  const requestEmailCode = () => {
    const address = email()
    setCodeNotice(null)
    return run(
      'request-code',
      async () => {
        const delivery = await cloudAccount.requestCode(address)
        if (delivery === undefined || delivery.status === 'sent') {
          setOtp('')
        }
        setCodeNotice(codeDeliveryNotice(delivery))
      },
      'code',
    )
  }
  const handleEmail: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (event) => {
    event.preventDefault()
    return requestEmailCode()
  }
  const handleCode: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (event) => {
    event.preventDefault()
    const value = otp()
    const address = email()
    const account = props.account
    const onSessionChange = props.onSessionChange
    return run(
      'sign-in',
      async () => {
        const profile = await cloudAccount.signIn(address, value)
        account.setProfile(profile)
        onSessionChange?.()
      },
      'email',
    )
  }
  const handleSignOut = () => {
    const account = props.account
    const onSessionChange = props.onSessionChange
    return run(
      'sign-out',
      async () => {
        await cloudAccount.signOut()
        account.setProfile(null)
        onSessionChange?.()
      },
      'email',
    )
  }
  return (
    <div class="grid gap-3 text-sm">
      <Switch>
        <Match when={props.account.state().status === 'checking'}>
          <p class="m-0 text-ui-muted" role="status">
            로그인 상태 확인 중…
          </p>
        </Match>
        <Match when={props.account.state().status === 'preview-unavailable'}>
          <SPreviewAccess onRetry={props.account.refresh} />
        </Match>
        <Match when={accountError(props.account)}>
          {(message) => <SAccountUnavailable message={message()} onRetry={props.account.refresh} />}
        </Match>
        <Match when={props.account.state().status === 'signed-out' && step() === 'email'}>
          <SCodeRequestForm
            email={email()}
            pending={pending() === 'request-code'}
            onEmail={setEmail}
            onSubmit={handleEmail}
          />
        </Match>
        <Match when={props.account.state().status === 'signed-out' && step() === 'code'}>
          <SCodeVerifyForm
            busy={busy()}
            code={otp()}
            notice={codeNotice()}
            requesting={pending() === 'request-code'}
            signingIn={pending() === 'sign-in'}
            onCode={setOtp}
            onEditEmail={() => {
              setOtp('')
              setStep('email')
            }}
            onRequest={requestEmailCode}
            onSubmit={handleCode}
          />
        </Match>
        <Match when={signedInAccount()}>
          {(profile) => (
            <SSignedInAccount
              busy={pending() === 'sign-out'}
              email={profile().email}
              onAccessRequired={(reason) => requireAccess(props.account, reason)}
              onRefreshPo={() => refreshPo()}
              onSignOut={handleSignOut}
              po={balance()?.balance ?? profile().po}
              poFailed={balance()?.failed === true}
              poPending={poPending()}
            />
          )}
        </Match>
      </Switch>
      <Show when={error()}>
        {(message) => (
          <p role="alert" class="m-0 text-ui-danger">
            {message()}
          </p>
        )}
      </Show>
    </div>
  )
}
