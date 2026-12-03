import {createMemo, For, Show} from 'solid-js'
import {activeTasks} from '../game/active-tasks'
import {cruiseSpeed} from '../game/cruise-distance'
import {
  cruiseDurationMilliseconds,
  DEV_WORK_MILLISECONDS,
  type JourneyClock,
  monthMilliseconds,
  remainingTime,
} from '../game/journey-time'
import type {OrderPreview} from '../game/orders'
import {pendingOrderTasks} from '../game/pending-order-tasks'
import {orderName} from '../game/presentation'
import {TASK_ACTION_NAMES, type TaskAction} from '../game/types'
import {SCommandBlocks} from './SCommandBlocks'

interface SPendingOrdersProps {
  readonly orders: readonly OrderPreview[]
  readonly clock?: JourneyClock
  readonly busy?: boolean
  readonly onControl?: (index: number, action: TaskAction) => void
}

const pendingTime = (
  tasks: NonNullable<ReturnType<typeof pendingOrderTasks>>,
  clock: JourneyClock,
): string => {
  const {location} = tasks.state
  if (tasks.ids.includes('travel') && location.kind === 'cruise') {
    const duration = clock.developmentSpeed
      ? DEV_WORK_MILLISECONDS
      : cruiseDurationMilliseconds(
          location.distance,
          location.allocation,
          cruiseSpeed(tasks.state),
          clock.dayMinutes,
        )
    return `남은 ${remainingTime(duration, clock.dayMinutes)}`
  }
  const estimates = activeTasks(tasks.state).filter(({id}) => tasks.ids.includes(id))
  if (estimates.length === 0 || estimates.some(({remaining}) => remaining === null)) {
    return '대기'
  }
  const months = Math.max(...estimates.map(({remaining}) => remaining ?? 0))
  const duration = clock.developmentSpeed
    ? DEV_WORK_MILLISECONDS
    : clock.monthAt - clock.serverNow + (months - 1) * monthMilliseconds(clock.dayMinutes)
  return `남은 ${remainingTime(duration, clock.dayMinutes)}`
}

export const SPendingOrders = (props: SPendingOrdersProps) => (
  <Show when={props.orders.length > 0}>
    <ol aria-label="명령 등록" class="m-0 list-none p-0">
      <For each={props.orders}>
        {(preview, index) => {
          const name = orderName(preview.before, preview.order)
          const tasks = createMemo(() => pendingOrderTasks(preview))
          const remaining = createMemo(() => {
            const current = tasks()
            const clock = props.clock
            return current === undefined || clock === undefined
              ? undefined
              : pendingTime(current, clock)
          })
          const toggle = (): TaskAction =>
            props.clock?.pausedOrders?.includes(index()) ? 'resume' : 'pause'
          return (
            <li class="flex min-h-7 flex-wrap items-start gap-2 py-0.5">
              <span aria-hidden="true" class="leading-6 text-muted">
                ◷
              </span>
              <SCommandBlocks labels={name.split(' → ')} />
              <Show when={remaining()}>
                {(label) => (
                  <output class="s-stat shrink-0 self-center whitespace-nowrap text-xs text-muted">
                    {label()}
                  </output>
                )}
              </Show>
              <Show when={props.onControl}>
                <For
                  each={
                    tasks() === undefined ? ['abandon' as const] : [toggle(), 'abandon' as const]
                  }
                >
                  {(action) => (
                    <button
                      type="button"
                      class="s-button min-h-6 shrink-0 px-2 py-0 text-xs text-muted"
                      aria-label={`${name} ${TASK_ACTION_NAMES[action]}`}
                      disabled={props.busy}
                      onClick={() => props.onControl?.(index(), action)}
                    >
                      {TASK_ACTION_NAMES[action]}
                    </button>
                  )}
                </For>
              </Show>
            </li>
          )
        }}
      </For>
    </ol>
  </Show>
)
