import {formatText} from '../text'
import {parameterName} from '@winter-love/wallpaper/settings/builtin/parameter-name'

import {createSignal, For, Show} from 'solid-js'
import type {
  PoffoTracking,
  PoffoTrackingBinding,
  PoffoTrackingBindings,
} from '@winter-love/poffo-player/tracking/settings'
import {
  resolveTrackingInversion,
  resolveTrackingParameter,
  TRACKING_AXES,
} from '@winter-love/poffo-player/tracking/parameters'
import type {ParameterSource} from '@winter-love/poffo-player'
import {SSelect} from '../controls/SSelect'

interface SPoffoTrackingBindingsProps {
  readonly mode?: PoffoTracking
  readonly source: ParameterSource
  readonly disclosure?: boolean
  readonly value?: PoffoTrackingBindings
  readonly onChange?: (bindings: PoffoTrackingBindings) => void | Promise<void>
}
const PARAMETER_PREFIX = 'id:'
export const SPoffoTrackingBindings = (props: SPoffoTrackingBindingsProps) => {
  const [open, setOpen] = createSignal(false)
  const source = () => props.source
  const handleToggle = (event: Event) => setOpen((event.currentTarget as HTMLDetailsElement).open)
  const update = (key: keyof PoffoTrackingBindings, patch: PoffoTrackingBinding) =>
    props.onChange?.({...props.value, [key]: {...props.value?.[key], ...patch}})
  const fields = (
    <Show when={(props.disclosure === false || open()) && !source().loading()}>
      <Show when={source().error()}>
        {(message) => (
          <p role="alert" class="m-0 text-xs text-ui-danger">
            {message() ?? ''}
          </p>
        )}
      </Show>
      <For
        each={TRACKING_AXES.filter((axis) => axis.key !== 'headZ' || props.mode === 'camera-pose')}
      >
        {(axis) => {
          const binding = () => props.value?.[axis.key]
          const selected = () => binding()?.parameterId
          const automatic = () => resolveTrackingParameter(source().parameters(), axis.key)
          const automaticLabel = () => {
            const parameter = automatic()
            return parameter === undefined ? '연결 없음' : parameterName(parameter)
          }
          const options = () => [
            {
              get label() {
                return formatText('자동 · {value0}', {value0: String(automaticLabel())})
              },
              value: 'auto',
            },
            {
              get label() {
                return '사용 안 함'
              },
              value: 'none',
            },
            ...source()
              .parameters()
              .map((parameter) => ({
                label: parameterName(parameter),
                value: `id:${parameter.id}`,
              })),
            ...(typeof selected() === 'string' &&
            !source()
              .parameters()
              .some((parameter) => parameter.id === selected())
              ? [
                  {
                    get label() {
                      return formatText('{value0} (없음)', {value0: String(selected())})
                    },
                    value: `id:${selected()}`,
                  },
                ]
              : []),
          ]
          const value = () =>
            selected() === undefined ? 'auto' : selected() === null ? 'none' : `id:${selected()}`
          const handleChange = (value: string) =>
            update(axis.key, {
              parameterId:
                value === 'auto'
                  ? undefined
                  : value === 'none'
                    ? null
                    : value.slice(PARAMETER_PREFIX.length),
            })
          const inverted = () =>
            resolveTrackingInversion(
              resolveTrackingParameter(source().parameters(), axis.key, selected()),
              axis.key,
              binding()?.inverted,
            )
          const handleInvert = () => update(axis.key, {inverted: !inverted()})
          const handleBlend = (blend: 'add' | 'overwrite') => update(axis.key, {blend})
          return (
            <div class="grid grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-2 py-1 text-[13px]">
              <span>{axis.label}</span>
              <SSelect
                label={formatText('{value0} 파라미터', {value0: String(axis.label)})}
                value={value()}
                options={options()}
                onChange={handleChange}
              />
              <button
                type="button"
                class="companion-ui-file-button aria-pressed:bg-ui-selected aria-pressed:text-ui-accent"
                aria-label={formatText('{value0} 방향 반전', {
                  value0: String(axis.label),
                })}
                aria-pressed={inverted()}
                onClick={handleInvert}
              >
                {inverted() ? '반전됨' : '반전'}
              </button>
              <div class="col-start-2 col-span-2">
                <SSelect
                  label={formatText('{value0} 적용 방식', {
                    value0: String(axis.label),
                  })}
                  value={binding()?.blend ?? 'overwrite'}
                  options={[
                    {
                      label: '덮어쓰기',
                      value: 'overwrite',
                    },
                    {
                      label: '더하기',
                      value: 'add',
                    },
                  ]}
                  onChange={handleBlend}
                />
              </div>
            </div>
          )
        }}
      </For>
    </Show>
  )
  return (
    <Show
      when={props.disclosure !== false}
      fallback={
        <section aria-label={'입력과 파라미터 연결'} class="grid gap-2">
          <h3 class="m-0 text-[13px] font-medium text-ui-text">{'입력과 파라미터 연결'}</h3>
          {fields}
        </section>
      }
    >
      <details class="companion-ui-disclosure-panel" onToggle={handleToggle}>
        <summary class="companion-ui-disclosure">{'입력과 파라미터 연결'}</summary>
        <div class="companion-ui-disclosure-content">{fields}</div>
      </details>
    </Show>
  )
}
