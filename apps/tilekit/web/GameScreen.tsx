import {createEffect, createSignal, For, onSettled, Show, untrack} from 'solid-js'
import {ScreenContent, type ScreenNode} from './ScreenContent'

interface GameScreenView {
  readonly id: number
  readonly revision: number
  readonly title: string
  readonly text: string
  readonly choices: readonly string[]
  readonly selected: number
  readonly cancel?: string
  readonly content: readonly ScreenNode[]
}

declare global {
  interface DocumentEventMap {
    'tilekit-screen': CustomEvent<GameScreenView | null>
  }
}

interface GameScreenProps {
  readonly scriptDialog: HTMLDialogElement
  readonly onCancel: () => void
  readonly onChoose: (revision: number, index: number) => void
}

export function GameScreen(props: GameScreenProps) {
  const [dialog, setDialog] = createSignal<HTMLDialogElement | null>(null)
  const [view, setView] = createSignal<GameScreenView | null>(null)
  const [choices, setChoices] = createSignal<readonly string[]>([])
  const scriptDialog = untrack(() => props.scriptDialog)
  const [scriptOpen, setScriptOpen] = createSignal(scriptDialog.open)
  let previous: GameScreenView | null = null

  onSettled(() => {
    const listeners = new AbortController()
    const options = {signal: listeners.signal}
    const syncScript = () => setScriptOpen(scriptDialog.open)
    document.addEventListener(
      'tilekit-screen',
      (event) => {
        const next = event.detail
        if (
          next?.id !== previous?.id ||
          next?.choices.some((label, index) => label !== previous?.choices[index]) ||
          next?.choices.length !== previous?.choices.length
        ) {
          setChoices(next?.choices ?? [])
        }
        previous = next
        setView(next)
        syncScript()
      },
      options,
    )
    scriptDialog.addEventListener('close', syncScript, options)
    return () => listeners.abort()
  })

  createEffect(
    () => ({
      choices: choices(),
      current: view(),
      element: dialog(),
      scriptOpen: scriptOpen(),
    }),
    (state, previous) => {
      const {current, element} = state
      if (element === null) {
        return
      }
      if (current === null || state.scriptOpen) {
        element.close()
        return
      }
      const opening = !element.open
      if (opening) {
        element.showModal()
      }
      if (
        opening ||
        state.choices !== previous?.choices ||
        current.selected !== previous?.current?.selected ||
        !element.contains(document.activeElement)
      ) {
        const selected = element.querySelector(`[data-screen-choice="${current.selected}"]`)
        const fallback = element.querySelector(
          current.cancel === undefined ? '#game-screen-title' : '#game-screen-cancel',
        )
        const target = selected ?? fallback
        if (target instanceof HTMLElement) {
          target.focus({preventScroll: true})
        }
      }
    },
  )

  const handleCancel = (event: Event) => {
    event.preventDefault()
    props.onCancel()
  }
  const choose = (index: number) => {
    const current = view()
    if (current !== null) {
      props.onChoose(current.revision, index)
    }
  }

  return (
    <dialog
      ref={setDialog}
      id="game-screen"
      class="fixed inset-x-0 top-auto bottom-4 m-auto box-border w-[calc(100%-2rem)] max-w-lg
        max-h-[calc(100dvh-2rem)] overflow-auto rounded-xl border border-slate-600 bg-slate-950 px-5 py-4
        text-slate-100 backdrop:bg-slate-950/15 shadow-xl"
      aria-labelledby="game-screen-title"
      aria-describedby="game-screen-text"
      onCancel={handleCancel}
    >
      <h2 id="game-screen-title" class="m-0 text-xl" tabindex="-1">
        {view()?.title}
      </h2>
      <p
        id="game-screen-text"
        class="my-3 whitespace-pre-line leading-relaxed text-slate-200"
        aria-live="polite"
        aria-atomic="true"
        hidden={!view()?.text}
      >
        {view()?.text}
      </p>
      <Show when={view()?.content.length}>
        <div class="my-3 grid gap-3">
          <ScreenContent nodes={view()?.content ?? []} onChoose={choose} />
        </div>
      </Show>
      <div class="flex flex-wrap gap-2">
        <div id="game-screen-choices" class="flex flex-wrap gap-2">
          <For each={choices()}>
            {(label, index) => (
              <button
                type="button"
                data-screen-choice={index() + 1}
                class="min-h-11 rounded-lg border border-emerald-300 bg-emerald-200 px-4 font-semibold
                  text-slate-950 hover:bg-emerald-100 focus-visible:outline-2
                  focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
                onClick={() => choose(index() + 1)}
              >
                {label}
              </button>
            )}
          </For>
        </div>
        <button
          id="game-screen-cancel"
          type="button"
          class="min-h-11 rounded-lg border border-slate-500 bg-slate-950 px-4 font-semibold text-slate-100
            hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-300"
          hidden={view()?.cancel === undefined}
          onClick={() => props.onCancel()}
        >
          {view()?.cancel}
        </button>
      </div>
    </dialog>
  )
}
