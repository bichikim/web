import {createEffect, createSignal, For, Show} from 'solid-js'
import {
  adminVoiceCatalog,
  type AdminVoiceCatalog,
  MAXIMUM_VOICE_NAME_LENGTH,
  type VoiceCatalogUpdate,
  voiceCatalogUpdate,
} from '../companion/voice-catalog'

const CATALOG = '/api/v1/admin/voice-catalog'
const CONFLICT = 409
const readCatalog = async () => {
  try {
    const response = await fetch(CATALOG)
    return response.ok ? adminVoiceCatalog.parse(await response.json()) : null
  } catch {
    return null
  }
}

interface VoiceRowProps {
  readonly voice: AdminVoiceCatalog['voices'][number]
  readonly isDefault: boolean
  readonly busy: boolean
  readonly onUpdate: (action: VoiceCatalogUpdate) => Promise<void>
}

const SVoiceRow = (props: VoiceRowProps) => (
  <li class="flex flex-wrap items-center justify-between gap-2 border-0 border-t border-solid border-ui-line py-3">
    <div class="min-w-0">
      <p class="m-0 break-all text-sm font-semibold">{props.voice.name}</p>
      <p class="m-0 break-all text-xs text-ui-muted">{props.voice.referenceId}</p>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <Show
        when={props.isDefault}
        fallback={
          <button
            class="admin-secondary"
            type="button"
            disabled={props.busy || !props.voice.enabled}
            onClick={() => props.onUpdate({action: 'set-default', id: props.voice.id})}
          >
            기본으로 지정
          </button>
        }
      >
        <span class="text-sm text-ui-muted">기본 목소리</span>
      </Show>
      <button
        class="admin-secondary"
        type="button"
        disabled={props.busy}
        onClick={() =>
          props.onUpdate({action: 'set-enabled', enabled: !props.voice.enabled, id: props.voice.id})
        }
      >
        {props.voice.enabled ? '끄기' : '켜기'}
      </button>
    </div>
  </li>
)

export const SAdminVoiceCatalog = () => {
  const [catalog, setCatalog] = createSignal<AdminVoiceCatalog | null | undefined>(undefined)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal('')
  const [name, setName] = createSignal('')
  const [referenceId, setReferenceId] = createSignal('')
  const draft = () =>
    voiceCatalogUpdate.safeParse({action: 'register', name: name(), referenceId: referenceId()})
      .data
  const refresh = async () => {
    setCatalog(undefined)
    setCatalog(await readCatalog())
  }
  createEffect(
    () => null,
    () => {
      refresh()
    },
  )

  const update = async (action: VoiceCatalogUpdate) => {
    if (busy()) {
      return
    }
    setBusy(true)
    setError('')
    try {
      const response = await fetch(CATALOG, {
        body: JSON.stringify(action),
        headers: {'Content-Type': 'application/json'},
        method: 'POST',
      })
      if (!response.ok) {
        setError(
          response.status === CONFLICT
            ? '목소리 목록을 확인하고 다시 시도해 주세요.'
            : '목소리 설정을 저장하지 못했어요.',
        )
        return
      }
      setCatalog(adminVoiceCatalog.parse(await response.json()))
      if (action.action === 'register') {
        setName('')
        setReferenceId('')
      }
    } catch {
      setError('목소리 설정을 저장하지 못했어요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="목소리 관리" class="admin-card grid min-w-0 gap-4 p-5 sm:p-6">
      <h2 class="m-0 text-lg font-semibold">목소리 관리</h2>
      <Show when={catalog() === undefined}>
        <p class="m-0 text-sm text-ui-muted" role="status">
          목소리 목록 불러오는 중…
        </p>
      </Show>
      <Show when={catalog() === null}>
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <span>목소리 목록을 불러오지 못했어요.</span>
          <button class="admin-secondary" type="button" onClick={refresh}>
            다시 불러오기
          </button>
        </div>
      </Show>
      <Show when={catalog()}>
        {(data) => (
          <>
            <form
              class="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
              onSubmit={(event) => {
                event.preventDefault()
                const action = draft()
                if (action !== undefined) {
                  update(action)
                }
              }}
            >
              <label class="grid min-w-0 gap-1 text-sm font-medium">
                표시 이름
                <input
                  class="admin-input"
                  required
                  maxlength={MAXIMUM_VOICE_NAME_LENGTH}
                  disabled={busy()}
                  value={name()}
                  onInput={(event) => setName(event.currentTarget.value)}
                />
              </label>
              <label class="grid min-w-0 gap-1 text-sm font-medium">
                Fish Audio 목소리 ID
                <input
                  class="admin-input"
                  required
                  maxlength="128"
                  disabled={busy()}
                  value={referenceId()}
                  onInput={(event) => setReferenceId(event.currentTarget.value)}
                />
              </label>
              <button
                class="admin-primary justify-self-start"
                type="submit"
                disabled={busy() || draft() === undefined}
              >
                목소리 등록
              </button>
            </form>
            <ul class="m-0 list-none p-0">
              <For
                each={data().voices}
                fallback={<li class="text-sm text-ui-muted">등록된 목소리가 없어요.</li>}
              >
                {(voice) => (
                  <SVoiceRow
                    voice={voice}
                    busy={busy()}
                    isDefault={data().defaultVoiceProfileId === voice.id}
                    onUpdate={update}
                  />
                )}
              </For>
            </ul>
          </>
        )}
      </Show>
      <Show when={error()}>
        {(message) => (
          <p class="m-0 text-sm text-ui-danger" role="alert">
            {message()}
          </p>
        )}
      </Show>
    </section>
  )
}
