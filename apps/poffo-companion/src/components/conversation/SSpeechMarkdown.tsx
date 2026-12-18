import {createEffect, createMemo, createSignal, type JSX, onCleanup} from 'solid-js'
import {fromMarkdown} from 'mdast-util-from-markdown'
import {gfmFromMarkdown} from 'mdast-util-gfm'
import {gfm} from 'micromark-extension-gfm'
import {SSpeechMarkdownNode} from './SSpeechMarkdownNode'
import {readoutRanges, type ReadoutText} from './readout-ranges'

interface SSpeechMarkdownProps {
  readonly source: string
  readonly trailing?: JSX.Element
  readonly reading?: ReadoutText
}
const READING_HIGHLIGHT = 'companion-reading'

export const SSpeechMarkdown = (props: SSpeechMarkdownProps) => {
  const [element, setElement] = createSignal<HTMLDivElement | null>(null)
  const document = createMemo(() =>
    fromMarkdown(props.source, {extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()]}),
  )
  createEffect(() => {
    const root = element()
    const reading = props.reading
    const registry = globalThis.CSS?.highlights
    if (
      root === null ||
      reading === undefined ||
      registry === undefined ||
      typeof Highlight === 'undefined'
    ) {
      return
    }
    const highlight = new Highlight(...readoutRanges(root, reading))
    registry.set(READING_HIGHLIGHT, highlight)
    onCleanup(() => {
      if (registry.get(READING_HIGHLIGHT) === highlight) {
        registry.delete(READING_HIGHLIGHT)
      }
    })
  })
  return (
    <div
      ref={setElement}
      class="grid min-w-0 gap-2 whitespace-pre-wrap [overflow-wrap:anywhere]
      [&::highlight(companion-reading)]:underline [&::highlight(companion-reading)]:decoration-ui-accent"
    >
      <SSpeechMarkdownNode node={document()} trailing={props.trailing} />
    </div>
  )
}
