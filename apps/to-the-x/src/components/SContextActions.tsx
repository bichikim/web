import {createMemo, createSignal, For, Show} from 'solid-js'
import type {GameState, Order} from '../game/types'
import type {ChartView} from '../rendering/chart'
import {COMMAND_NAMES} from './command'
import {type ContextAction, contextActions} from './context-actions'
import {SCommand} from './SCommand'

export interface SContextActionsProps {
  readonly state: GameState
  readonly selection: string
  readonly view: ChartView
  readonly onQueue: (order: Order) => boolean | void
}
export const SContextActions = (props: SContextActionsProps) => {
  const [dialog, setDialog] = createSignal<HTMLDialogElement>()
  const [action, setAction] = createSignal<ContextAction | null>(null)
  const [target, setTarget] = createSignal('')
  const [choices, setChoices] = createSignal<readonly ContextAction[]>([])
  const actions = createMemo(() => contextActions(props.state, props.selection, props.view))
  const open = () => {
    setTarget(props.selection)
    setChoices(actions())
    setAction(null)
    dialog()?.showModal()
  }
  const handleQueue = (order: Order) => {
    if (props.onQueue(order) === false) {
      return
    }
    dialog()?.close()
    setAction(null)
  }
  return (
    <>
      <Show when={actions().length > 0}>
        <button class="s-button min-h-7 shrink-0 px-2 py-0 text-xs" onClick={open}>
          행동
        </button>
      </Show>
      <dialog
        ref={setDialog}
        class="s-dialog"
        aria-label={action() === null ? '행동' : COMMAND_NAMES[action()!]}
        onClose={() => setAction(null)}
      >
        <header class="mb-3 flex items-center justify-between gap-2">
          <h2 class="m-0 text-base font-medium">
            {action() === null ? '행동' : COMMAND_NAMES[action()!]}
          </h2>
          <button
            class="s-button min-h-7 px-2 py-0"
            aria-label="예약 닫기"
            onClick={() => dialog()?.close()}
          >
            ×
          </button>
        </header>
        <Show
          when={action()}
          keyed
          fallback={
            <div class="flex max-h-[60dvh] flex-col gap-1 overflow-y-auto" aria-label="가능한 행동">
              <For each={choices()}>
                {(item) => (
                  <button class="s-button text-left" onClick={() => setAction(item)}>
                    {COMMAND_NAMES[item]}
                  </button>
                )}
              </For>
            </div>
          }
        >
          {(selected) => (
            <SCommand
              state={props.state}
              selection={target()}
              initialAction={selected}
              onQueue={handleQueue}
            />
          )}
        </Show>
      </dialog>
    </>
  )
}
