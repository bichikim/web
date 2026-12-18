import {createSignal, Show, untrack} from 'solid-js'
import type {AdminModelSettings} from '../companion/model-settings'
import {
  fishVoiceModel,
  MAXIMUM_VOICE_CONCURRENCY,
  type VoiceSettings,
  voiceSettings,
} from '../companion/voice-settings'

interface SAdminVoiceProps {
  readonly busy: boolean
  readonly settings: VoiceSettings
  readonly onSave: (settings: VoiceSettings) => Promise<AdminModelSettings | null>
}

export const SAdminVoice = (props: SAdminVoiceProps) => {
  const [model, setModel] = createSignal(untrack(() => props.settings.model))
  const [concurrency, setConcurrency] = createSignal(
    untrack(() => String(props.settings.concurrency)),
  )
  const draft = () =>
    voiceSettings.safeParse({concurrency: Number(concurrency()), model: model()}).data
  const changed = () =>
    model() !== props.settings.model || Number(concurrency()) !== props.settings.concurrency

  return (
    <section aria-label="Fish Audio 설정" class="admin-card min-w-0 p-5 sm:p-6">
      <form
        class="grid max-w-md gap-4"
        onSubmit={async (event) => {
          event.preventDefault()
          const next = draft()
          if (next === undefined || !changed() || props.busy) {
            return
          }
          const saved = await props.onSave(next)
          if (saved !== null) {
            setModel(saved.voice.model)
            setConcurrency(String(saved.voice.concurrency))
          }
        }}
      >
        <label class="grid gap-1 text-sm font-medium">
          Fish Audio 모델
          <select
            class="admin-input"
            disabled={props.busy}
            value={model()}
            onChange={(event) => setModel(fishVoiceModel.parse(event.currentTarget.value))}
          >
            <option value="s3-pro-free">S3 Pro 무료</option>
            <option value="s3-pro">S3 Pro 유료</option>
          </select>
        </label>
        <Show when={model() === 's3-pro'}>
          <p class="m-0 text-sm text-ui-muted">유료 모델을 적용하면 합성 사용료가 발생합니다.</p>
        </Show>
        <label class="grid gap-1 text-sm font-medium">
          동시 음성 합성 한도
          <input
            class="admin-input"
            disabled={props.busy}
            type="number"
            required
            step="1"
            min="1"
            max={MAXIMUM_VOICE_CONCURRENCY}
            value={concurrency()}
            onInput={(event) => setConcurrency(event.currentTarget.value)}
          />
          <span class="font-normal text-ui-muted">Fish Audio 플랜 한도 이내로 설정하세요.</span>
        </label>
        <button
          class="admin-primary justify-self-start"
          type="submit"
          disabled={props.busy || !changed() || draft() === undefined}
        >
          음성 설정 적용
        </button>
      </form>
    </section>
  )
}
