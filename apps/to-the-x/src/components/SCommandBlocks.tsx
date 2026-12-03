import {For} from 'solid-js'
interface SCommandBlocksProps {
  readonly labels: readonly string[]
}
export const SCommandBlocks = (props: SCommandBlocksProps) => (
  <span class="flex min-w-0 flex-1 flex-wrap items-center gap-1">
    <For each={props.labels}>
      {(label) => (
        <>
          <span class="s-command-block break-words px-2 leading-6">{label}</span>{' '}
        </>
      )}
    </For>
  </span>
)
