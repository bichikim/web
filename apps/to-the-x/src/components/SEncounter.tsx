import {mothershipFleet, mothershipId} from '../game/mothership-fleet'
import {useExplorationStory} from '../use-exploration-story'
import {SExplorationEvent} from './SExplorationEvent'
import {createMemo, createSignal, Show, untrack} from 'solid-js'
import {encounterText} from '../game/presentation'
import type {GameState, Order} from '../game/types'
import type {GameController} from '../use-game'
export interface SEncounterProps {
  readonly actual: GameState
  readonly game: GameController
}
export const SEncounter = (props: SEncounterProps) => {
  const [dialog, setDialog] = createSignal<HTMLDialogElement>()
  const generation = useExplorationStory(untrack(() => props.game))
  const exploration = createMemo(() =>
    props.actual.explorations?.find(
      (event) => event.state.kind !== 'finished' || !event.state.acknowledged,
    ),
  )
  const legacy = createMemo(() => mothershipFleet(props.actual).find((ship) => ship.event !== null))
  const legacyEvent = () => legacy()?.event ?? null
  const queueLegacy = (order: Order) => {
    const ship = legacy()
    if (ship !== undefined) {
      props.game.queue(
        ship.shipId === mothershipId(props.actual) ? order : {...order, ship: ship.shipId},
      )
    }
  }
  const handleClose = () => {
    const event = exploration()
    if (event?.state.kind === 'finished') {
      props.game.acknowledgeExploration(event.id)
    }
  }
  return (
    <Show when={legacyEvent() !== null || exploration() !== undefined}>
      <button
        class="s-button min-h-8 border-amber px-2 py-1 text-xs text-amber"
        onClick={() => dialog()?.showModal()}
      >
        조우
      </button>
      <dialog ref={setDialog} class="s-dialog" aria-label="항해 중 조우" onClose={handleClose}>
        <header class="flex items-center justify-between">
          <h2 class="m-0 text-base font-medium">수신 기록</h2>
          <button
            class="s-button min-h-7 px-2 py-0"
            aria-label="조우 닫기"
            onClick={() => dialog()?.close()}
          >
            ×
          </button>
        </header>
        <Show
          when={exploration()}
          fallback={
            <>
              <p class="my-3 text-sm leading-relaxed">{encounterText(legacyEvent())}</p>
              <form method="dialog" class="flex flex-wrap gap-2">
                <Show when={legacyEvent() === 'refugees'}>
                  <button
                    class="s-button"
                    onClick={() => queueLegacy({choice: 'assist', type: 'respond'})}
                  >
                    동족을 구조한다
                  </button>
                </Show>
                <Show when={legacyEvent() === 'archive'}>
                  <button
                    class="s-button"
                    onClick={() => queueLegacy({choice: 'study', type: 'respond'})}
                  >
                    기록을 연구한다
                  </button>
                </Show>
                <Show when={legacyEvent() === 'drones'}>
                  <button
                    class="s-button"
                    onClick={() => queueLegacy({choice: 'engage', type: 'respond'})}
                  >
                    제어 장치 무력화
                  </button>
                </Show>
                <button
                  class="s-button text-muted"
                  onClick={() => queueLegacy({choice: 'leave', type: 'respond'})}
                >
                  지금은 지나간다
                </button>
              </form>
            </>
          }
        >
          {(event) => (
            <SExplorationEvent
              event={event()}
              game={props.game}
              loading={generation.loading()}
              failed={generation.failed()}
              onGenerate={generation.generate}
            />
          )}
        </Show>
      </dialog>
    </Show>
  )
}
