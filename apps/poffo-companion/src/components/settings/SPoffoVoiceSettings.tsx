import {invoke, isTauri} from '@tauri-apps/api/core'
import {createMemo, createResource, Show} from 'solid-js'
import {DEFAULT_POFFO_VOICE, type PoffoVoice} from '@winter-love/wallpaper/settings/voice'
import {SNumberInput} from '../controls/SNumberInput'
import {SSwitch} from '../controls/SSwitch'
import {SSelect} from '../controls/SSelect'
import {voiceCatalog} from '../../../../poffo/src/companion/voice-catalog'
import {SVoiceSample} from './SVoiceSample'

interface SPoffoVoiceSettingsProps {
  readonly value?: PoffoVoice
  readonly disabled?: boolean
  readonly onChange?: (voice: PoffoVoice) => void | Promise<void>
  readonly voiceProfileId?: string | undefined
  readonly onVoiceProfileChange: (id: string | undefined) => void | Promise<void>
}
const LUMI_SAMPLE = new URL('../../assets/voice/lumi.flac', import.meta.url).href
// These profile IDs are seeded by 019-companion-starter-voices.sql.
const VOICE_SAMPLES = new Map([
  [
    'd13700d4-2a68-4549-8e16-5f2c9c1f6676',
    new URL('../../assets/voice/hayoon.flac', import.meta.url).href,
  ],
  [
    '7097cf2c-fd77-478c-8b5c-99cf3210d958',
    new URL('../../assets/voice/hyejin.flac', import.meta.url).href,
  ],
  [
    'cff0c8ef-c461-46f9-b05b-a13e3d31443c',
    new URL('../../assets/voice/dohyeon.flac', import.meta.url).href,
  ],
])

export const SPoffoVoiceSettings = (props: SPoffoVoiceSettingsProps) => {
  const value = createMemo(() => props.value ?? DEFAULT_POFFO_VOICE)
  const [catalog] = createResource(isTauri, () =>
    invoke<unknown>('companion_voice_catalog')
      .then((response) => voiceCatalog.parse(response))
      .catch(() => null),
  )
  const selectedVoice = () => catalog()?.voices.find(({id}) => id === props.voiceProfileId)?.id
  const sample = () => {
    const data = catalog()
    if (!data) {
      return undefined
    }
    const id = selectedVoice() ?? data.defaultVoiceProfileId
    return id === null ? LUMI_SAMPLE : VOICE_SAMPLES.get(id)
  }
  const voiceOptions = createMemo(() => {
    const data = catalog()
    const choices = data?.voices ?? []
    if (choices.length === 0) {
      return []
    }
    const defaultName = choices.find(({id}) => id === data?.defaultVoiceProfileId)?.name
    return [
      {label: `기본 · ${defaultName ?? '루미'}`, value: ''},
      ...choices.map(({id, name}) => ({label: name, value: id})),
    ]
  })
  const change = (patch: Partial<PoffoVoice>) => props.onChange?.({...value(), ...patch})
  const disabled = () => props.disabled || props.onChange === undefined
  return (
    <section aria-label={'위젯 음성 설정'} class="grid gap-4 text-[13px]">
      <div class="flex items-center justify-between gap-2">
        <h3 class="m-0 font-semibold text-ui-text">{'읽어주기'}</h3>
        <SSwitch
          label={'말풍선 읽어주기'}
          checked={value().enabled}
          disabled={disabled()}
          onChange={(enabled) => change({enabled})}
        />
      </div>
      <div class="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3">
        <span class="text-ui-muted">{'엔진'}</span>
        <span>Fish Audio S3 Pro · 클라우드</span>
        <span class="text-ui-muted">목소리</span>
        <SSelect
          label="목소리"
          options={voiceOptions()}
          value={selectedVoice() ?? ''}
          placeholder={catalog.loading ? '불러오는 중…' : '선택할 목소리 없음'}
          disabled={disabled() || catalog.loading}
          onChange={(id) => props.onVoiceProfileChange(id || undefined)}
        />
        <Show when={catalog.loading}>
          <span role="status" class="sr-only">
            목소리 목록을 불러오는 중이에요.
          </span>
        </Show>
        <Show when={catalog() === null}>
          <p role="status" class="col-span-full m-0 text-xs text-ui-muted">
            목소리 목록을 불러오지 못했어요.
          </p>
        </Show>
      </div>
      <fieldset
        aria-label={'읽기 재생 설정'}
        class="m-0 grid min-w-0 grid-cols-[4rem_minmax(0,1fr)] items-center gap-3 border-0 p-0"
      >
        <legend class="sr-only">{'읽기 재생 설정'}</legend>
        <span class="text-ui-muted">{'속도'}</span>
        <div class="flex min-w-0 items-center gap-2">
          <SNumberInput
            label={'읽기 속도'}
            value={value().speed}
            min={0.5}
            max={2}
            step={0.05}
            disabled={disabled()}
            onChange={(speed) => change({speed})}
          />
          <span class="text-xs text-ui-muted">×</span>
        </div>
        <span class="text-ui-muted">{'음량'}</span>
        <div class="flex min-w-0 items-center gap-2">
          <SNumberInput
            label={'읽기 음량'}
            value={value().volume}
            min={0}
            max={100}
            step={5}
            disabled={disabled()}
            onChange={(volume) => change({volume})}
          />
          <span class="text-xs text-ui-muted">%</span>
        </div>
      </fieldset>
      <Show when={sample()} keyed>
        {(src) => (
          <SVoiceSample
            src={src}
            disabled={disabled()}
            speed={value().speed}
            volume={value().volume}
          />
        )}
      </Show>
    </section>
  )
}
