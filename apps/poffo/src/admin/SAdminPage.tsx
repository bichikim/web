import {createSignal, For, Match, Show, Switch} from 'solid-js'
import {SAdminLogin} from './SAdminLogin'
import {SAdminModel} from './SAdminModel'
import {SAdminCompaction} from './SAdminCompaction'
import {SAdminUsage} from './SAdminUsage'
import {SAdminVoice} from './SAdminVoice'
import {SAdminVoiceCatalog} from './SAdminVoiceCatalog'
import {useAdminModel} from './use-admin-model'

const sections = [
  {id: 'model', title: '대화 모델'},
  {id: 'voice', title: '음성 모델'},
  {id: 'usage', title: '사용자 한도'},
] as const

export const SAdminPage = () => {
  const admin = useAdminModel()
  const [view, setView] = createSignal<(typeof sections)[number]['id']>('model')
  const settings = () => {
    const current = admin.screen()
    return current.kind === 'ready' ? current.settings : null
  }

  return (
    <main class="admin-theme min-h-100dvh bg-ui-canvas font-sans text-ui-text accent-ui-accent">
      <header class="border-b border-b-solid border-ui-line bg-ui-panel">
        <div class="box-border mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-8">
          <a
            href="/"
            class="rounded-sm text-lg font-bold tracking-tight text-ui-accent no-underline
              focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2
              focus-visible:outline-ui-focus"
          >
            Poffo <span class="ml-1 text-sm font-medium text-ui-muted">관리자</span>
          </a>
          <Show when={settings()}>
            {(account) => (
              <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span class="min-w-0 break-all text-sm text-ui-muted">{account().email}</span>
                <button
                  type="button"
                  class="admin-secondary"
                  disabled={admin.busy()}
                  onClick={admin.signOut}
                >
                  로그아웃
                </button>
              </div>
            )}
          </Show>
        </div>
      </header>
      <div class="box-border mx-auto grid max-w-5xl gap-5 px-5 py-9 sm:px-8 sm:py-14">
        <Switch>
          <Match when={admin.screen().kind === 'loading'}>
            <p class="m-0 text-sm text-ui-muted" role="status">
              계정 확인 중…
            </p>
          </Match>
          <Match when={admin.screen().kind === 'sign-in'}>
            <SAdminLogin
              busy={admin.busy()}
              onRequestCode={admin.requestCode}
              onSignIn={admin.signIn}
            />
          </Match>
          <Match when={admin.screen().kind === 'denied'}>
            <section class="admin-card box-border mx-auto w-full max-w-sm p-6 shadow-sm">
              <h1 class="m-0 text-xl font-bold">관리자 권한이 필요합니다</h1>
              <button
                class="admin-secondary mt-5"
                type="button"
                onClick={admin.signOut}
                disabled={admin.busy()}
              >
                다른 계정으로 로그인
              </button>
            </section>
          </Match>
          <Match when={admin.screen().kind === 'unavailable'}>
            <section class="admin-card box-border mx-auto w-full max-w-sm p-6 shadow-sm">
              <h1 class="m-0 text-xl font-bold">관리자 설정을 불러오지 못했습니다</h1>
              <button class="admin-primary mt-5" type="button" onClick={admin.refresh}>
                다시 시도
              </button>
            </section>
          </Match>
          <Match when={settings()}>
            {(model) => (
              <>
                <nav aria-label="관리자 설정" class="flex flex-wrap gap-2">
                  <For each={sections}>
                    {(section) => (
                      <button
                        type="button"
                        aria-pressed={view() === section.id ? 'true' : 'false'}
                        onClick={() => setView(section.id)}
                        class="admin-tab"
                      >
                        {section.title}
                      </button>
                    )}
                  </For>
                </nav>
                <Switch>
                  <Match when={view() === 'model'}>
                    <h1 class="m-0 text-2xl font-bold tracking-tight sm:text-3xl">
                      컴패니언 대화 모델
                    </h1>
                    <SAdminModel settings={model()} busy={admin.busy()} onSave={admin.save} />
                    <SAdminCompaction
                      policy={model().compaction}
                      busy={admin.busy()}
                      onSave={admin.saveCompaction}
                    />
                  </Match>
                  <Match when={view() === 'voice'}>
                    <h1 class="m-0 text-2xl font-bold tracking-tight sm:text-3xl">
                      컴패니언 음성 모델
                    </h1>
                    <SAdminVoice
                      settings={model().voice}
                      busy={admin.busy()}
                      onSave={admin.saveVoice}
                    />
                    <SAdminVoiceCatalog />
                  </Match>
                  <Match when={view() === 'usage'}>
                    <SAdminUsage />
                  </Match>
                </Switch>
              </>
            )}
          </Match>
        </Switch>
        <Show when={admin.feedback()}>
          {(message) => (
            <p role="alert" class="m-0 text-center text-sm font-medium text-ui-danger">
              {message()}
            </p>
          )}
        </Show>
      </div>
    </main>
  )
}
