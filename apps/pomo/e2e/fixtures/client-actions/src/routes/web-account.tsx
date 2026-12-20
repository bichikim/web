import {createSignal, Show} from 'solid-js'
import {WebAccount} from 'src/components/user-auth/WebAccount'
import {AuthProvider, useAuth} from 'src/features/auth/AuthProvider'
import {useCloudTextUsage} from 'src/features/cloud-text/use-cloud-text-usage'

const UsageStatus = () => {
  const usage = useCloudTextUsage()
  return <p role="status">{usage.error() ? 'Usage unavailable' : 'Checking usage'}</p>
}

const SessionStatus = () => {
  const authentication = useAuth()
  return (
    <p role="status" aria-label="Web session">
      {authentication.state().kind}
    </p>
  )
}

export default function WebAccountFixture() {
  const [shouldCheckUsage, setShouldCheckUsage] = createSignal(false)

  return (
    <AuthProvider>
      <main>
        <WebAccount />
        <SessionStatus />
        <button onClick={() => setShouldCheckUsage(true)} type="button">
          Check AI usage
        </button>
        <Show when={shouldCheckUsage()}>
          <UsageStatus />
        </Show>
      </main>
    </AuthProvider>
  )
}
