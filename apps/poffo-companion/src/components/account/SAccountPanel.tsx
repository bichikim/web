import {type ComponentProps, createSignal, Show} from 'solid-js'
import {cloudError} from '../../features/conversation'
import {SettingsNavigationContext, useSettingsNavigation} from '../../features/settings-navigation'
import {SCloudAccount} from '../SCloudAccount'
import {SSettingsPath} from '../controls/SSettingsPath'

interface SAccountPanelProps extends ComponentProps<typeof SCloudAccount> {
  readonly onClose: () => void
}

export const SAccountPanel = (props: SAccountPanelProps) => {
  const [content, setContent] = createSignal<HTMLDivElement | null>(null)
  const navigation = useSettingsNavigation(
    () => ({label: '계정', options: []}),
    () => content()?.scrollTo({top: 0}),
  )
  const sessionExpired = () => {
    const state = props.account.state()
    return state.status === 'signed-out' && state.expired
  }

  return (
    <SettingsNavigationContext.Provider value={navigation}>
      <div class="grid max-h-[min(48rem,90dvh)] min-w-0 grid-rows-[auto_minmax(0,1fr)]">
        <header class="flex min-w-0 items-center gap-2 border-0 border-b border-solid border-ui-line px-3 py-2">
          <SSettingsPath label="계정 경로" />
          <button type="button" class="companion-button shrink-0" onClick={() => props.onClose()}>
            닫기
          </button>
        </header>
        <div
          ref={setContent}
          class="grid min-h-0 min-w-0 gap-3 overflow-y-auto overscroll-contain p-4"
          aria-busy={navigation.pending()}
          inert={navigation.pending()}
        >
          <Show when={sessionExpired()}>
            <p class="m-0 text-sm text-ui-muted" role="status">
              {cloudError('session-expired')}
            </p>
          </Show>
          <SCloudAccount
            account={props.account}
            replyPending={props.replyPending}
            onSessionChange={props.onSessionChange}
          />
        </div>
      </div>
    </SettingsNavigationContext.Provider>
  )
}
