import {Show} from 'solid-js'
import {SQuantityField} from '../event-composition/SQuantityField'
import {STRUCTURE_KINDS} from './catalog'
import {SStructureInput} from './SStructureInput'
import {SStructurePreview} from './SStructurePreview'
import {useStoryStructure} from './use-story-structure'
import {usePlayerContext} from '../event-composition/use-player-context'
import {SStructureSettings} from './SStructureSettings'
import {SSelect} from '../../components/SSelect'

const EDITOR_CLASSES = [
  'h-120 min-h-64 w-full min-w-0 resize-y border border-line bg-deep p-3 ',
  'font-mono text-xs leading-relaxed text-paper focus:outline-signal',
].join('')

export const SStoryStructure = () => {
  const player = usePlayerContext()
  const input = useStoryStructure(() => (player.failed() ? null : player.value()))
  const handleEdit = (event: InputEvent & {currentTarget: HTMLTextAreaElement}) =>
    input.edit(event.currentTarget.value)

  return (
    <div class="mx-auto grid w-full max-w-6xl gap-6 p-4 md:p-6">
      <div class="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <label class="grid min-w-0 gap-2 text-sm text-muted">
          이야기 종류
          <SSelect
            aria-label="이야기 종류"
            containerClass="w-full"
            options={STRUCTURE_KINDS.map((kind) => ({label: kind.name, value: kind.id}))}
            value={input.kind()}
            onChange={input.chooseKind}
          />
        </label>
        <SQuantityField
          label="무작위 조합 시드"
          value={input.seed()}
          maximum={input.maximumSeed}
          onInput={input.chooseSeed}
        />
        <button class="s-button" type="button" onClick={input.randomize}>
          무작위 조합
        </button>
      </div>
      <SStructureSettings input={input} player={player} />
      <Show when={input.context() === null || input.structure() === null}>
        <p class="m-0 text-sm text-error" role="alert">
          입력값을 확인해 주세요
        </p>
      </Show>
      <Show when={input.structure()}>
        {(structure) => <SStructurePreview structure={structure()} />}
      </Show>
      <div class="grid min-w-0 gap-6 lg:grid-cols-2">
        <details class="min-w-0 border-t border-line pt-4">
          <summary class="cursor-pointer text-sm text-muted">사건 구조</summary>
          <textarea
            aria-label="사건 구조"
            aria-invalid={input.structure() === null ? 'true' : 'false'}
            class={[`${EDITOR_CLASSES} mt-4`, {'border-error': input.structure() === null}]}
            spellcheck={false}
            value={input.source()}
            onInput={handleEdit}
          />
        </details>
        <details class="min-w-0 border-t border-line pt-4">
          <summary class="cursor-pointer text-sm text-muted">LLM 입력</summary>
          <div class="mt-4">
            <Show when={input.input()}>{(text) => <SStructureInput text={text()} />}</Show>
          </div>
        </details>
      </div>
    </div>
  )
}
