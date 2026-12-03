import {createMemo, Show} from 'solid-js'
import {SUPERTONIC_VOICES} from '@winter-love/supertonic/model'
import {SUPERTONIC_LANGUAGE_OPTIONS} from '@winter-love/supertonic/language'
import {DEFAULT_POFFO_VOICE, type PoffoVoice} from '@winter-love/wallpaper/settings/voice'
import {useVoicePreview} from '@winter-love/voice-readout/use-voice-preview'
import {createCompanionVoiceClient} from '../../features/voice/client'
import {SSelect} from '../controls/SSelect'
import {SNumberInput} from '../controls/SNumberInput'
import {SSwitch} from '../controls/SSwitch'

interface SPoffoVoiceSettingsProps {
  readonly value?: PoffoVoice
  readonly disabled?: boolean
  readonly onChange?: (voice: PoffoVoice) => void | Promise<void>
}
const STATUS = {
  get buffering() {
    return '재생하며 다음 음성 생성 중…'
  },
  get download() {
    return '음성 모델 준비 중…'
  },
  get generating() {
    return '음성 생성 중…'
  },
  idle: '',
  get paused() {
    return '일시정지'
  },
  get playing() {
    return '재생 중…'
  },
}
export const SPoffoVoiceSettings = (props: SPoffoVoiceSettingsProps) => {
  const value = createMemo(() => props.value ?? DEFAULT_POFFO_VOICE)
  const preview = useVoicePreview(() => value(), createCompanionVoiceClient)
  const languages = createMemo(() => {
    const names = new Intl.DisplayNames(['ko'], {type: 'language'})
    return SUPERTONIC_LANGUAGE_OPTIONS.map((option) => ({
      label: option.value === 'na' ? '언어 중립' : (names.of(option.value) ?? option.label),
      value: option.value,
    }))
  })
  const change = (patch: Partial<PoffoVoice>) => props.onChange?.({...value(), ...patch})
  const disabled = () => props.disabled || props.onChange === undefined
  return (
    <section aria-label={'위젯 음성 설정'} class="grid gap-4 text-[13px]">
      <div class="flex items-center justify-between gap-2">
        <h3 class="m-0 font-semibold text-stone-800">{'읽어주기'}</h3>
        <SSwitch
          label={'말풍선 읽어주기'}
          checked={value().enabled}
          disabled={disabled()}
          onChange={(enabled) => change({enabled})}
        />
      </div>
      <div class="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3">
        <span class="text-stone-600">{'언어'}</span>
        <SSelect
          label={'읽어주기 언어'}
          value={value().language}
          disabled={disabled()}
          options={languages()}
          onChange={(language) => change({language})}
        />
      </div>
      <Show when={value().provider === 'local'}>
        <fieldset aria-label={'로컬 음성 모델'} class="m-0 grid min-w-0 gap-3 border-0 p-0">
          <legend class="sr-only">{'로컬 음성 모델'}</legend>
          <div class="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3">
            <span class="text-stone-600">{'모델'}</span>
            <SSelect
              label={'음성 모델'}
              value={value().model}
              disabled={disabled()}
              options={[
                {label: 'INT8 · 145 MB', value: 'int8'},
                {label: 'Full · 398 MB', value: 'full'},
              ]}
              onChange={(model) => change({model})}
            />
            <span class="text-stone-600">{'목소리'}</span>
            <SSelect
              label={'목소리'}
              value={value().voice}
              disabled={disabled()}
              options={SUPERTONIC_VOICES.map((item) => ({label: item.label, value: item.id}))}
              onChange={(voice) => change({voice})}
            />
          </div>
          <div class="flex items-center justify-between gap-3">
            <span class="text-stone-600">{'GPU 가속'}</span>
            <SSwitch
              label={'GPU 가속'}
              checked={value().gpu}
              disabled={disabled()}
              onChange={(gpu) => change({gpu})}
            />
          </div>
        </fieldset>
      </Show>
      <fieldset
        aria-label={'읽기 재생 설정'}
        class="m-0 grid min-w-0 grid-cols-[4rem_minmax(0,1fr)] items-center gap-3 border-0 p-0"
      >
        <legend class="sr-only">{'읽기 재생 설정'}</legend>
        <span class="text-stone-600">{'속도'}</span>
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
          <span class="text-xs text-stone-500">×</span>
        </div>
        <span class="text-stone-600">{'음량'}</span>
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
          <span class="text-xs text-stone-500">%</span>
        </div>
      </fieldset>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <span role="status" class="text-xs text-stone-500">
          {STATUS[preview.status()]}
        </span>
        <button
          type="button"
          class="companion-ui-file-button"
          disabled={disabled()}
          onClick={preview.play}
        >
          {preview.status() === 'idle'
            ? preview.error() === null
              ? '미리듣기'
              : '다시 듣기'
            : '중지'}
        </button>
      </div>
      <Show when={preview.error()}>
        {(error) => (
          <p role="alert" class="m-0 text-xs text-red-700">
            {error() ?? ''}
          </p>
        )}
      </Show>
    </section>
  )
}
