import {createSignal, For, Show} from 'solid-js'
import {SCommandBlocks} from '../../components/SCommandBlocks'
import {SCommandToken} from '../../components/SCommandToken'
import {SSelect} from '../../components/SSelect'
import {SShipSectionPicker} from '../../components/SShipSectionPicker'
import {START_SYSTEM_OPTIONS} from '../../components/start-system-options'
import {SThemeColors} from './SThemeColors'

const STATES = [
  {disabled: false, invalid: false, name: '기본'},
  {disabled: true, invalid: false, name: '비활성'},
  {disabled: false, invalid: true, name: '오류'},
] as const
const COMMAND_TAG = {key: 'target', label: '모함 아크', value: 'mothership'} as const

export const SDesignSystem = () => {
  const [selection, setSelection] = createSignal('random')
  const [input, setInput] = createSignal('모함 아크')
  const [section, setSection] = createSignal(0)
  const [tag, setTag] = createSignal(true)
  const [editing, setEditing] = createSignal(false)
  const handleRandomize = () => {
    const choices = START_SYSTEM_OPTIONS.filter((entry) => entry.value !== selection())
    setSelection(choices[Math.floor(Math.random() * choices.length)].value)
  }
  return (
    <div class="mx-auto grid w-full max-w-5xl gap-8 p-4 md:p-6">
      <section aria-labelledby="design-dropdowns" class="grid min-w-0 gap-4">
        <h2 id="design-dropdowns" class="m-0 border-b border-line pb-3 text-base font-medium">
          드롭다운
        </h2>
        <div class="grid min-w-0 gap-4 md:grid-cols-3">
          <For each={STATES}>
            {(state) => (
              <label class="grid min-w-0 gap-2 text-sm text-muted">
                {state.name}
                <SSelect
                  aria-label={state.name}
                  containerClass="w-full"
                  value={selection()}
                  disabled={state.disabled}
                  aria-invalid={state.invalid ? 'true' : undefined}
                  class={{'border-error': state.invalid}}
                  options={START_SYSTEM_OPTIONS.map((option) => ({
                    label: option.name,
                    value: option.value,
                  }))}
                  onChange={setSelection}
                />
              </label>
            )}
          </For>
        </div>
      </section>
      <section aria-labelledby="design-sections" class="grid gap-4">
        <h2 id="design-sections" class="m-0 border-b border-line pb-3 text-base font-medium">
          구간
        </h2>
        <div class="flex flex-wrap gap-4">
          <SShipSectionPicker
            count={3}
            section={{index: section(), modules: [], used: 0}}
            onSelect={setSection}
          />
          <SShipSectionPicker
            count={1}
            section={{index: 0, modules: [], used: 0}}
            onSelect={setSection}
          />
        </div>
      </section>
      <section aria-labelledby="design-buttons" class="grid gap-4">
        <h2 id="design-buttons" class="m-0 border-b border-line pb-3 text-base font-medium">
          버튼
        </h2>
        <div class="flex flex-wrap gap-3">
          <button type="button" class="s-button" onClick={handleRandomize}>
            무작위
          </button>
          <button type="button" class="s-action" onClick={handleRandomize}>
            무작위
          </button>
          <button type="button" class="s-button" disabled>
            무작위
          </button>
        </div>
      </section>
      <section aria-labelledby="design-inputs" class="grid min-w-0 gap-4">
        <h2 id="design-inputs" class="m-0 border-b border-line pb-3 text-base font-medium">
          입력
        </h2>
        <div class="grid min-w-0 gap-4 md:grid-cols-3">
          <For each={STATES}>
            {(state) => (
              <label class="grid min-w-0 gap-2 text-sm text-muted">
                {state.name}
                <input
                  class={[
                    's-select w-full min-w-0 disabled:opacity-35',
                    {'border-error': state.invalid},
                  ]}
                  value={input()}
                  disabled={state.disabled}
                  aria-invalid={state.invalid ? 'true' : undefined}
                  onInput={(event) => setInput(event.currentTarget.value)}
                />
              </label>
            )}
          </For>
        </div>
      </section>
      <section aria-labelledby="design-tags" class="grid gap-4">
        <h2 id="design-tags" class="m-0 border-b border-line pb-3 text-base font-medium">
          태그
        </h2>
        <div class="grid gap-2 font-mono text-xs">
          <div class="flex min-h-7 items-center gap-2">
            <span aria-hidden="true" class="leading-6 text-muted">
              ↻
            </span>
            <SCommandBlocks labels={['식량 재배 기술 연구']} />
          </div>
          <div class="flex min-h-8 flex-wrap items-center gap-1">
            <span aria-hidden="true" class="text-signal">
              ❯
            </span>
            <Show when={tag()}>
              <SCommandToken
                block={COMMAND_TAG}
                editing={editing()}
                onEdit={() => setEditing((current) => !current)}
                onRemove={() => setTag(false)}
              />
            </Show>
          </div>
        </div>
      </section>
      <SThemeColors />
    </div>
  )
}
