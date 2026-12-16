import {For, Show} from 'solid-js'
import {
  type LipSyncShape,
  type LipSyncSource,
  MAXIMUM_LIPSYNC_GAIN,
  type PoffoLipSync,
} from '@winter-love/poffo-player/lipsync/settings'
import type {ParameterSource} from '@winter-love/poffo-player'
import type {PoffoTrackingBinding} from '@winter-love/poffo-player/tracking/settings'
import {SPoffoLipSyncBinding} from './SPoffoLipSyncBinding'
import {SSelect} from '../controls/SSelect'
import {SNumberInput} from '../controls/SNumberInput'
import {DEFAULT_COMPANION_LIPSYNC} from '../../features/library/lipsync'

interface SPoffoLipSyncSettingsProps {
  readonly source: ParameterSource
  readonly value?: PoffoLipSync
  readonly onChange?: (value: PoffoLipSync) => void | Promise<void>
}
const SHAPES: readonly {readonly value: LipSyncShape; readonly label: string}[] = [
  {
    get label() {
      return '아'
    },
    value: 'a',
  },
  {
    get label() {
      return '이'
    },
    value: 'i',
  },
  {
    get label() {
      return '우'
    },
    value: 'u',
  },
  {
    get label() {
      return '에'
    },
    value: 'e',
  },
  {
    get label() {
      return '오'
    },
    value: 'o',
  },
  {
    get label() {
      return '닫힘'
    },
    value: 'closed',
  },
]
export const SPoffoLipSyncSettings = (props: SPoffoLipSyncSettingsProps) => {
  const value = (): PoffoLipSync => props.value ?? DEFAULT_COMPANION_LIPSYNC
  const update = (patch: Partial<PoffoLipSync>) => props.onChange?.({...value(), ...patch})
  const handleSource = (source: LipSyncSource) => update({source})
  const handleBinding = (shape: LipSyncShape, binding: PoffoTrackingBinding) =>
    update({shapes: {...value().shapes, [shape]: binding}})
  const handleGain = (gain: number) => update({gain})
  return (
    <section aria-label={'립싱크 연결'} class="grid gap-2 text-[13px]">
      <h3 class="m-0 font-semibold text-ui-text">{'립싱크'}</h3>
      <div class="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-3">
        <span class="text-ui-muted">{'입력'}</span>
        <SSelect
          label={'립싱크 입력'}
          value={value().source}
          options={
            [
              {
                label: '끄기',
                value: 'off',
              },
              {
                label: '읽어주는 음성',
                value: 'voice',
              },
              {
                label: '말풍선 글',
                value: 'speech',
              },
            ] as const
          }
          disabled={props.onChange === undefined}
          onChange={handleSource}
        />
      </div>
      <Show when={value().source !== 'off'}>
        <For each={SHAPES}>
          {(shape) => (
            <SPoffoLipSyncBinding
              label={shape.label}
              shape={shape.value}
              parameters={props.source.parameters()}
              value={value().shapes?.[shape.value]}
              disabled={props.source.loading() || props.onChange === undefined}
              onChange={(binding) => handleBinding(shape.value, binding)}
            />
          )}
        </For>
        <div class="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-3">
          <span class="whitespace-nowrap text-ui-muted">{'움직임 배율'}</span>
          <div class="flex min-w-0 items-center gap-2">
            <SNumberInput
              label={'립싱크 움직임 배율'}
              value={value().gain ?? DEFAULT_COMPANION_LIPSYNC.gain}
              min={0}
              max={MAXIMUM_LIPSYNC_GAIN}
              step={0.1}
              disabled={props.onChange === undefined}
              onChange={handleGain}
            />
            <span class="text-xs text-ui-muted">×</span>
          </div>
        </div>
        <Show when={props.source.error()}>
          {(message) => (
            <p role="alert" class="m-0 text-xs text-ui-danger">
              {message() ?? ''}
            </p>
          )}
        </Show>
      </Show>
    </section>
  )
}
