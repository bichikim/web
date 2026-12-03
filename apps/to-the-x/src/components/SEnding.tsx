import {createEffect, createSignal, Show} from 'solid-js'
import type {GameState} from '../game/types'
import type {GameController} from '../use-game'
export interface SEndingProps {
  readonly actual: GameState
  readonly game: GameController
}
export const SEnding = (props: SEndingProps) => {
  const [dialog, setDialog] = createSignal<HTMLDialogElement>()
  let displayed = ''
  const ended = () => props.actual.phase === 'lost'
  createEffect(
    () => [props.actual.phase, dialog(), props.game.homeRupture()] as const,
    ([phase, element, rupturing]) => {
      if (phase !== 'lost') {
        displayed = ''
        return
      }
      if (!rupturing && element !== undefined && displayed !== phase) {
        element.showModal()
        displayed = phase
      }
    },
  )
  const restart = () => {
    dialog()?.close()
    props.game.reset()
  }
  return (
    <Show when={ended()}>
      <button class="s-button min-h-8 px-2 py-1 text-xs" onClick={() => dialog()?.showModal()}>
        결과
      </button>
      <dialog class="s-dialog" ref={setDialog} aria-label="여정 결과">
        <header class="flex justify-end">
          <button
            class="s-button min-h-7 px-2 py-0"
            aria-label="결과 닫기"
            onClick={() => dialog()?.close()}
          >
            ×
          </button>
        </header>
        <h2 class="mb-6 mt-2 text-xl font-normal">생존 인구 전멸</h2>
        <button class="s-button" onClick={restart}>
          새 여정 설정
        </button>
      </dialog>
    </Show>
  )
}
