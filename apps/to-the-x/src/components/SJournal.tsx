import {journeyDayNumber} from '../game/journey-time'
import {CRAFT_STATUS_NAMES} from '../game/catalog'
import {createSignal, For, Show} from 'solid-js'
import type {GameState} from '../game/types'
import {Portal} from '@solidjs/web'
export interface SJournalProps {
  readonly actual: GameState
  readonly planned: GameState
  /** Called before opening a journal view; omitted when no parent menu needs closing. */
  readonly onOpen?: () => void
}
export const SJournal = (props: SJournalProps) => {
  const [dialog, setDialog] = createSignal<HTMLDialogElement>()
  const [mode, setMode] = createSignal<'log' | 'crafts'>('log')
  const open = (next: 'log' | 'crafts') => {
    setMode(next)
    props.onOpen?.()
    dialog()?.showModal()
  }
  return (
    <div class="flex min-w-0 items-center gap-1">
      <button class="s-button min-h-8 px-2 py-1 text-xs" onClick={() => open('log')}>
        기록
      </button>
      <button class="s-button min-h-8 px-2 py-1 text-xs" onClick={() => open('crafts')}>
        함선 {props.planned.crafts.length}
      </button>
      <Portal>
        <dialog ref={setDialog} class="s-dialog" aria-label="항해 기록과 함선">
          <header class="mb-3 flex items-center justify-between">
            <h2 class="m-0 text-base font-medium">
              {mode() === 'log' ? '항해 기록' : '함선 상태'}
            </h2>
            <button
              class="s-button min-h-7 px-2 py-0"
              aria-label="기록 닫기"
              onClick={() => dialog()?.close()}
            >
              ×
            </button>
          </header>
          <Show
            when={mode() === 'log'}
            fallback={
              <ul
                class="m-0 mb-3 max-h-[60dvh] list-none space-y-3 overflow-y-auto overscroll-contain p-0"
                aria-label="함선 상태"
              >
                <For each={props.planned.crafts}>
                  {(craft) => (
                    <li class="text-sm leading-6">
                      <strong class="font-normal text-signal">{craft.name}</strong> ·{' '}
                      {CRAFT_STATUS_NAMES[craft.status]}
                      <div class="text-xs text-muted">
                        에너지 {craft.energy} · 적재{' '}
                        {Object.values(craft.hold).reduce((sum, value) => sum + value, 0)}
                      </div>
                    </li>
                  )}
                </For>
              </ul>
            }
          >
            <ol
              class="m-0 mb-3 max-h-[60dvh] list-none space-y-3 overflow-y-auto overscroll-contain p-0"
              aria-label="항해 기록"
            >
              <For each={props.actual.log.toReversed()}>
                {(entry) => (
                  <li
                    class={[
                      'text-sm leading-6',
                      {
                        'text-amber': entry.tone === 'warning',
                        'text-signal': entry.tone === 'discovery',
                      },
                    ]}
                  >
                    <span class="mr-2 font-mono text-xs text-muted">
                      {journeyDayNumber(entry.turn)}–{journeyDayNumber(entry.turn + 1) - 1}일
                    </span>
                    {entry.text}
                  </li>
                )}
              </For>
            </ol>
          </Show>
        </dialog>
      </Portal>
    </div>
  )
}
