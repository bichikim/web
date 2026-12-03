import {createMemo, createSignal} from 'solid-js'
export interface SNarrationInputProps {
  readonly input: unknown
}
export const SNarrationInput = (props: SNarrationInputProps) => {
  const text = createMemo(() => JSON.stringify(props.input, null, 2) ?? '')
  const [field, setField] = createSignal<HTMLTextAreaElement | null>(null)
  const handleCopy = async () => {
    try {
      await globalThis.navigator.clipboard.writeText(text())
    } catch {
      const input = field()
      input?.focus()
      input?.select()
    }
  }
  return (
    <section class="min-w-0 border-t border-line pt-5" aria-label="LLM 입력">
      <div class="mb-3 flex items-center justify-between gap-3">
        <h3 class="m-0 text-sm font-medium">LLM 입력</h3>
        <button class="s-button min-h-8 px-3 py-1 text-xs" type="button" onClick={handleCopy}>
          복사
        </button>
      </div>
      <textarea
        ref={setField}
        aria-label="LLM 입력"
        readonly
        spellcheck={false}
        value={text()}
        class={[
          'min-h-64 w-full min-w-0 resize-y border border-line bg-deep p-3 ',
          'font-mono text-xs leading-relaxed text-paper focus:outline-signal',
        ].join('')}
      />
    </section>
  )
}
