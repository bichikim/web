import {createSignal} from 'solid-js'

const EDITOR_CLASSES = [
  'h-120 min-h-64 w-full min-w-0 resize-y border border-line bg-deep p-3 ',
  'font-mono text-xs leading-relaxed text-paper focus:outline-signal',
].join('')

export interface SStructureInputProps {
  readonly text: string
}

export const SStructureInput = (props: SStructureInputProps) => {
  const [field, setField] = createSignal<HTMLTextAreaElement | null>(null)
  const handleCopy = async () => {
    try {
      await globalThis.navigator.clipboard.writeText(props.text)
    } catch {
      field()?.focus()
      field()?.select()
    }
  }
  return (
    <section class="min-w-0 space-y-3" aria-label="LLM 입력">
      <div class="flex items-center justify-between gap-3">
        <h2 class="m-0 text-base font-medium">LLM 입력</h2>
        <button class="s-button min-h-8 px-3 py-1 text-xs" type="button" onClick={handleCopy}>
          복사
        </button>
      </div>
      <textarea
        ref={setField}
        class={EDITOR_CLASSES}
        aria-label="LLM 입력"
        readonly
        spellcheck={false}
        value={props.text}
      />
    </section>
  )
}
