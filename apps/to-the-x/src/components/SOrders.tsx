import {createEffect, createMemo, createSignal, For, Show} from 'solid-js'
import type {JSX} from '@solidjs/web'
import {previewOrders, taskActions} from '../game/engine'
import {fleetTasks} from '../game/fleet-tasks'
import {
  formatDailyRate,
  journeyNow,
  monthMilliseconds,
  remainingTime,
  SECOND_MILLISECONDS,
} from '../game/journey-time'
import {mothershipId, selectMothership} from '../game/mothership-fleet'
import {isStationOrder} from '../game/orbital-station'
import {type GameState, type Order, TASK_ACTION_NAMES} from '../game/types'
import type {GameController} from '../use-game'
import {SCommand} from './SCommand'
import {SCommandBlocks} from './SCommandBlocks'
import {SPendingOrders} from './SPendingOrders'
export interface SOrdersProps {
  readonly actual: GameState
  readonly planned: GameState
  readonly game: GameController
  readonly selection: string
  readonly selectionPart?: string
  readonly selectionRevision?: number
  readonly children?: JSX.Element
}
const useOrderClock = (running: () => boolean) => {
  const [since, setSince] = createSignal(Date.now())
  createEffect(running, (running) => {
    if (!running) {
      return
    }
    let frame: number
    let last = -1
    const update = () => {
      const now = Date.now()
      const second = Math.floor(now / SECOND_MILLISECONDS)
      if (second !== last) {
        last = second
        setSince(now)
      }
      frame = requestAnimationFrame(update)
    }
    update()
    return () => cancelAnimationFrame(frame)
  })
  return since
}
export const SOrders = (props: SOrdersProps) => {
  const state = () => props.game.state() ?? props.actual
  const ongoing = createMemo(() => fleetTasks(state()))
  const projection = createMemo(() => previewOrders(state()))
  const planned = createMemo(() => {
    if (projection().orders.length === 0) {
      return props.planned
    }
    return selectMothership(projection().state, mothershipId(props.actual)) ?? props.planned
  })
  const paused = () => props.game.clock()?.paused === true
  const [draft, setDraft] = createSignal(1)
  const since = useOrderClock(() => ongoing().length > 0 && !paused())
  const queue = (order: Order) =>
    props.game.queue(
      isStationOrder(order) ||
        mothershipId(props.actual) === mothershipId(props.game.state() ?? props.actual)
        ? order
        : {...order, ship: mothershipId(props.actual)},
    )
  const handleQueue = async (order: Order) => {
    if (await queue(order)) {
      setDraft((previous) => previous + 1)
    }
  }
  const remaining = (task: ReturnType<typeof ongoing>[number]): string => {
    const clock = props.game.clock()
    if (task.paused) {
      return '일시 중지'
    }
    if (clock === undefined) {
      return '대기'
    }
    const deadline =
      task.id === 'travel'
        ? clock.cruise[task.ship]?.arrivalAt
        : task.remaining === null
          ? undefined
          : (clock.workAt ??
            clock.monthAt + (task.remaining - 1) * monthMilliseconds(clock.dayMinutes))
    if (deadline === undefined) {
      return '대기'
    }
    const now = journeyNow(clock, Math.max(since(), clock.receivedAt ?? since()))
    return `남은 ${remainingTime(deadline - now, clock.dayMinutes)}`
  }
  const energy = (task: ReturnType<typeof ongoing>[number]) =>
    task.id === 'travel' ? (props.game.clock()?.cruise[task.ship]?.energy ?? 0) : task.energy
  return (
    <section class="shrink-0 px-2 py-2 md:px-3" aria-label="텍스트 명령">
      <Show when={ongoing().length > 0 || projection().orders.length > 0}>
        <div class="mb-2 max-h-[28dvh] overflow-y-auto overscroll-contain font-mono text-xs">
          <SPendingOrders
            orders={projection().orders}
            clock={props.game.clock()}
            busy={props.game.busy()}
            onControl={props.game.controlPendingOrder}
          />
          <Show when={ongoing().length > 0}>
            <ol class="m-0 list-none p-0" aria-label="진행 중인 명령">
              <For each={ongoing()}>
                {(task) => (
                  <li class="flex min-h-7 flex-wrap items-start gap-2 py-0.5">
                    <span aria-hidden="true" class="leading-6 text-muted">
                      ↻
                    </span>
                    <SCommandBlocks labels={task.blocks} />
                    <Show when={energy(task) > 0 && !task.paused}>
                      <output
                        aria-label="사용 에너지"
                        class="s-stat shrink-0 self-center whitespace-nowrap text-xs text-muted"
                      >
                        에너지 {task.id === 'travel' ? energy(task) : formatDailyRate(energy(task))}
                      </output>
                    </Show>
                    <output class="s-stat shrink-0 self-center whitespace-nowrap text-xs text-muted">
                      {remaining(task)}
                    </output>
                    <For
                      each={taskActions(
                        selectMothership(planned(), task.ship) ?? planned(),
                        task.id,
                      )}
                    >
                      {(action) => (
                        <button
                          type="button"
                          class="s-button min-h-6 shrink-0 px-2 py-0 text-xs text-muted"
                          aria-label={`${task.name} ${TASK_ACTION_NAMES[action]}`}
                          disabled={props.game.busy()}
                          onClick={() =>
                            props.game.queue({
                              action,
                              task: task.id,
                              type: 'task-control',
                              ...(task.ship === mothershipId(props.game.state() ?? props.actual)
                                ? {}
                                : {ship: task.ship}),
                            })
                          }
                        >
                          {TASK_ACTION_NAMES[action]}
                        </button>
                      )}
                    </For>
                  </li>
                )}
              </For>
            </ol>
          </Show>
        </div>
      </Show>
      <div class="mb-1 flex items-center justify-end gap-2 empty:hidden">{props.children}</div>
      <Show when={draft()} keyed>
        {(_draft) => (
          <SCommand
            disabled={props.game.busy()}
            terminal
            deferred={paused()}
            state={planned()}
            selection={props.selection}
            selectionPart={props.selectionPart}
            selectionRevision={props.selectionRevision}
            onQueue={handleQueue}
          />
        )}
      </Show>
    </section>
  )
}
