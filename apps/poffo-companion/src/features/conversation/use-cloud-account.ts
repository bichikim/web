import {type Accessor, createResource, createSignal, onCleanup} from 'solid-js'
import {cloudAccount, type CloudAccountProfile, cloudError} from './cloud'

type AccountStatus =
  | {readonly status: 'checking'}
  | {readonly status: 'signed-out'; readonly expired: boolean}
  | {readonly status: 'signed-in'; readonly profile: CloudAccountProfile}
  | {readonly status: 'preview-unavailable'}
  | {readonly status: 'unavailable'; readonly message: string}

const accountStatus = (profile: CloudAccountProfile | null): AccountStatus =>
  profile === null ? {expired: false, status: 'signed-out'} : {profile, status: 'signed-in'}

const checkAccount = async (): Promise<AccountStatus> => {
  try {
    return accountStatus(await cloudAccount.current())
  } catch (cause) {
    if (cause === 'session-expired') {
      return {expired: true, status: 'signed-out'}
    }
    if (cause === 'preview-access') {
      return {status: 'preview-unavailable'}
    }
    return {message: cloudError(cause), status: 'unavailable'}
  }
}

const recheckOnResume = (recheck: () => void) => {
  const handleResume = () => {
    if (
      document.visibilityState === 'visible' &&
      document.documentElement.dataset.androidForeground !== 'false'
    ) {
      recheck()
    }
  }
  document.addEventListener('visibilitychange', handleResume)
  globalThis.addEventListener('poffo-foreground', handleResume)
  globalThis.addEventListener('online', handleResume)
  onCleanup(() => {
    document.removeEventListener('visibilitychange', handleResume)
    globalThis.removeEventListener('poffo-foreground', handleResume)
    globalThis.removeEventListener('online', handleResume)
  })
}

export const useCloudAccount = (enabled: Accessor<boolean>) => {
  const [account, {mutate, refetch}] = createResource(enabled, checkAccount)
  const [storedScope, {mutate: setStoredScope}] = createResource(enabled, () =>
    cloudAccount.savedArchiveScope().catch(() => null),
  )
  const [accessRequired, setAccessRequired] = createSignal<'login' | 'preview-access'>()
  const state = (): AccountStatus => {
    const required = accessRequired()
    if (required === 'preview-access') {
      return {status: 'preview-unavailable'}
    }
    if (required === 'login') {
      const previous = account.latest
      const expired =
        previous?.status === 'signed-in' || (previous?.status === 'signed-out' && previous.expired)
      return {expired, status: 'signed-out'}
    }
    return account.loading ? {status: 'checking'} : (account() ?? {status: 'checking'})
  }

  const refresh = () => {
    const checked = refetch()
    setAccessRequired((required) => (required === 'preview-access' ? undefined : required))
    return checked
  }
  const recheckPreviewAccess = () => {
    const {status} = state()
    if (
      enabled() &&
      !account.loading &&
      (status === 'preview-unavailable' || status === 'unavailable')
    ) {
      refresh()
    }
  }
  recheckOnResume(recheckPreviewAccess)
  const archiveScope = () => {
    const current = state()
    if (current.status === 'signed-in') {
      return current.profile.archiveScope ?? current.profile.email ?? undefined
    }
    if (current.status === 'signed-out' || account.latest?.status === 'signed-out') {
      return undefined
    }
    const previous = account.latest
    return previous?.status === 'signed-in'
      ? (previous.profile.archiveScope ?? previous.profile.email ?? undefined)
      : (storedScope.latest ?? undefined)
  }

  return {
    archiveScope,
    recheckPreviewAccess,
    refresh,
    requireLogin: () => setAccessRequired('login'),
    requirePreviewAccess: () => setAccessRequired('preview-access'),
    setProfile: (profile: CloudAccountProfile | null) => {
      setStoredScope(profile?.archiveScope ?? profile?.email ?? null)
      mutate(accountStatus(profile))
      setAccessRequired(undefined)
    },
    state,
  }
}
