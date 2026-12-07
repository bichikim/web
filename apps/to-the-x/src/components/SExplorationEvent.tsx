import {createMemo, For, Show} from 'solid-js'
import type {ExplorationEvent} from '../game/exploration-contract'
import type {GameController} from '../use-game'
import {SOutcomeStory} from '../experiments/event-composition/SOutcomeStory'
export interface SExplorationEventProps {
  readonly event: ExplorationEvent
  readonly game: GameController
  readonly loading?: boolean
  readonly failed?: boolean
  readonly onGenerate?: () => void
}
export const SExplorationEvent = (props: SExplorationEventProps) => {
  const story = createMemo(() => {
    const current = props.event.state
    return current.kind === 'pending' ? null : current.story
  })
  const queued = () =>
    props.game
      .state()
      ?.orders.some(
        (order) => order.type === 'respond-exploration' && order.event === props.event.id,
      )
  const ending = createMemo(() => {
    const current = props.event.state
    return current.kind === 'finished'
      ? current.story.outcomes.find(
          (outcome) => outcome.choiceId === current.choiceId && outcome.kind === current.outcome,
        )
      : undefined
  })
  const handleGenerate = () => props.onGenerate?.()
  const choose = (choice: string) =>
    props.game.queue({choice, event: props.event.id, type: 'respond-exploration'})
  return (
    <section class="space-y-4" aria-label="이벤트 이야기">
      <Show when={props.event.state.kind === 'pending'}>
        <Show when={props.loading}>
          <span class="text-sm text-muted">생성 중</span>
        </Show>
        <Show when={props.failed}>
          <p class="text-sm text-error" role="alert">
            생성 실패
          </p>
          <button class="s-button" type="button" onClick={handleGenerate}>
            이야기 생성
          </button>
        </Show>
      </Show>
      <Show when={story()}>
        {(current) => (
          <>
            <h3 class="m-0 text-lg">{current().title}</h3>
            <p class="whitespace-pre-wrap text-sm leading-loose">{current().story}</p>
            <div class="flex flex-col gap-2">
              <For each={current().choices}>
                {(choice) => (
                  <button
                    class="s-button whitespace-normal text-left"
                    type="button"
                    disabled={props.event.state.kind !== 'ready' || queued()}
                    onClick={() => choose(choice.id)}
                  >
                    {choice.text}
                  </button>
                )}
              </For>
            </div>
          </>
        )}
      </Show>
      <Show when={ending()}>{(outcome) => <SOutcomeStory outcome={outcome()} />}</Show>
    </section>
  )
}
