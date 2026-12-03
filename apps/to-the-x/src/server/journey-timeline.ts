import {FAILURE_MESSAGES} from '../game/catalog'
import {cancelOrder, executeOrder, previewOrders, queueOrder} from '../game/orders'
import {cruiseAllocation, cruiseSpeed} from '../game/cruise-distance'
import {
  cruiseDurationMilliseconds,
  cruiseFraction,
  cruiseLegMilliseconds,
  type CruiseWindow,
  DEFAULT_JOURNEY_DAY,
  DEV_WORK_MILLISECONDS,
  type JourneyDayMinutes,
  monthMilliseconds,
} from '../game/journey-time'
import {mothershipFleet, mothershipId, selectMothership} from '../game/mothership-fleet'
import {advanceTravel, completeFastWork} from '../game/resolve-turn'
import {copyGame, record} from '../game/state'
import {pendingOrderTasks} from '../game/pending-order-tasks'
import {taskProgress} from '../game/task-progress'
import {advanceTurn} from '../game/turn'
import {isTaskPaused} from '../game/is-task-paused'
import type {Failure, GameState, Order, TaskAction} from '../game/types'

export interface JourneyTimeline {
  readonly state: GameState
  readonly revision: number
  readonly clockAt: number
  readonly dayMinutes: JourneyDayMinutes
  readonly developmentSpeed: boolean
  readonly paused: boolean
  readonly pausedOrders?: readonly number[]
  readonly monthAt: number
  readonly workAt: number | null
  readonly cruise: Readonly<Record<string, CruiseWindow>>
}

type JourneyTiming = Pick<JourneyTimeline, 'dayMinutes' | 'developmentSpeed'>

const MAX_EVENTS_PER_READ = 120
const FAST_MISSIONS = new Set(['outbound', 'returning'])
const hasWork = (state: GameState): boolean =>
  mothershipFleet(state).some(({shipId}) => {
    const ship = selectMothership(state, shipId)!
    return taskProgress(ship).some(
      ({id}) =>
        id !== 'travel' &&
        !isTaskPaused(ship, id) &&
        (!id.startsWith('craft:') ||
          ship.crafts.some(
            (craft) =>
              id === `craft:${craft.id}:${craft.status}` &&
              (FAST_MISSIONS.has(craft.status) || craft.job === 'survey'),
          )),
    )
  })

const travelStep = (state: GameState, shipId: string, fast = false): GameState => {
  const reference = mothershipId(state)
  const ship = copyGame(selectMothership(state, shipId)!)
  advanceTravel(ship, fast)
  return selectMothership(ship, reference) ?? ship
}

const move = (state: GameState, shipId: string, distance: number, energy: number): GameState => {
  const reference = mothershipId(state)
  const selected = selectMothership(state, shipId)!
  const {location} = selected
  if (location.kind !== 'cruise') {
    return state
  }
  const ship = copyGame(selected)
  ship.energy += energy
  if (location.distance > distance) {
    ship.location = {...location, distance: location.distance - distance, prepaid: energy < 0}
  } else {
    ship.location = {kind: 'orbit', planet: location.target, system: location.system}
    record(ship, '목표 행성 궤도에 진입했다.')
  }
  return selectMothership(ship, reference)!
}
const scheduleCruise = (
  state: GameState,
  existing: JourneyTimeline['cruise'],
  now: number,
  timing: JourneyTiming,
): Pick<JourneyTimeline, 'cruise' | 'state'> => {
  const {dayMinutes, developmentSpeed} = timing
  let current = state
  const cruise: Record<string, CruiseWindow> = {}
  mothershipFleet(state).forEach(({shipId}) => {
    const ship = selectMothership(current, shipId)!
    const {location} = ship
    if (location.kind !== 'cruise' || isTaskPaused(ship, 'travel')) {
      return
    }
    const active = existing[shipId]
    if (active !== undefined) {
      cruise[shipId] = active
      return
    }
    const energy = Math.min(cruiseAllocation(ship), ship.energy)
    if (energy <= 0) {
      return
    }
    const speed = cruiseSpeed(ship)
    const distance = developmentSpeed
      ? location.distance
      : Math.min(location.distance, energy * speed)
    const duration = developmentSpeed
      ? DEV_WORK_MILLISECONDS
      : cruiseLegMilliseconds(distance, location.allocation, speed, dayMinutes)
    const endsAt = now + duration
    const arrivalAt =
      endsAt +
      cruiseDurationMilliseconds(
        location.distance - distance,
        location.allocation,
        speed,
        dayMinutes,
      )
    current = move(current, shipId, 0, -energy)
    cruise[shipId] = {arrivalAt, distance, endsAt, energy, startedAt: now}
  })
  return {cruise, state: current}
}

export const settleInterruptedCruise = (
  timeline: JourneyTimeline,
  order: Order,
  now: number,
): GameState => {
  const controlsTravel =
    order.type === 'task-control' && order.task === 'travel' && order.action !== 'resume'
  if (!controlsTravel && order.type !== 'move') {
    return timeline.state
  }
  const shipId = order.ship ?? mothershipId(timeline.state)
  const window = timeline.cruise[shipId]
  return window === undefined ? timeline.state : settleCruiseAt(timeline.state, shipId, window, now)
}

const settleCruiseAt = (state: GameState, shipId: string, window: CruiseWindow, now: number) => {
  const fraction = cruiseFraction(window, now)
  return move(
    state,
    shipId,
    window.distance * fraction,
    window.energy - Math.ceil(window.energy * fraction),
  )
}

export const updateJourney = (
  timeline: JourneyTimeline,
  state: GameState,
  now: number,
): JourneyTimeline => {
  const arrived = mothershipFleet(state).reduce(
    (current, ship) => (ship.location.kind === 'warp' ? travelStep(current, ship.shipId) : current),
    state,
  )
  const preserved = Object.fromEntries(
    mothershipFleet(arrived).flatMap(({shipId, location}) => {
      const previous = selectMothership(timeline.state, shipId)?.location
      return timeline.cruise[shipId] !== undefined &&
        location.kind === 'cruise' &&
        previous?.kind === 'cruise' &&
        location.allocation === previous.allocation &&
        location.target === previous.target &&
        location.from === previous.from &&
        location.distance === previous.distance &&
        location.prepaid === true
        ? [[shipId, timeline.cruise[shipId]] as const]
        : []
    }),
  )
  return {
    ...timeline,
    ...scheduleCruise(arrived, preserved, now, timeline),
    revision: timeline.revision + 1,
    workAt:
      timeline.developmentSpeed && hasWork(arrived)
        ? (timeline.workAt ?? now + DEV_WORK_MILLISECONDS)
        : null,
  }
}

export const setDevelopmentSpeed = (
  timeline: JourneyTimeline,
  enabled: boolean,
): JourneyTimeline => {
  if (enabled === timeline.developmentSpeed) {
    return timeline
  }
  const state = Object.entries(timeline.cruise).reduce(
    (current, [shipId, window]) => settleCruiseAt(current, shipId, window, timeline.clockAt),
    timeline.state,
  )
  return updateJourney(
    {...timeline, cruise: {}, developmentSpeed: enabled, workAt: null},
    state,
    timeline.clockAt,
  )
}

/** Rescale scheduled calendar events about the current instant, preserving each voyage's fraction. */
export const rescaleJourneyCalendar = (
  timeline: JourneyTimeline,
  previousMonthMilliseconds: number,
): JourneyTimeline => {
  const scale = monthMilliseconds(timeline.dayMinutes) / previousMonthMilliseconds
  if (scale === 1) {
    return timeline
  }
  const relative = (instant: number) => timeline.clockAt + (instant - timeline.clockAt) * scale
  return {
    ...timeline,
    cruise: timeline.developmentSpeed
      ? timeline.cruise
      : Object.fromEntries(
          Object.entries(timeline.cruise).map(([id, window]) => [
            id,
            {
              ...window,
              arrivalAt: relative(window.arrivalAt),
              endsAt: relative(window.endsAt),
              startedAt: relative(window.startedAt),
            },
          ]),
        ),
    monthAt: relative(timeline.monthAt),
  }
}

export const setJourneyDayMinutes = (
  timeline: JourneyTimeline,
  dayMinutes: JourneyDayMinutes,
): JourneyTimeline =>
  timeline.dayMinutes === dayMinutes
    ? timeline
    : rescaleJourneyCalendar(
        {...timeline, dayMinutes, revision: timeline.revision + 1},
        monthMilliseconds(timeline.dayMinutes),
      )

type JourneyOrderResult =
  | {readonly ok: true; readonly timeline: JourneyTimeline}
  | {readonly ok: false; readonly reason: Failure}

const pauseNewTasks = (before: GameState, after: GameState, order: Order): GameState => {
  const created = pendingOrderTasks({after, before, order})
  return (
    created?.ids.reduce((state, id) => {
      const result = executeOrder(state, {
        action: 'pause',
        ship: created.ship,
        task: id,
        type: 'task-control',
      })
      return result.ok ? result.state : state
    }, after) ?? after
  )
}

export const controlPendingOrder = (
  timeline: JourneyTimeline,
  index: number,
  action: TaskAction,
): JourneyOrderResult => {
  if (!timeline.paused || timeline.state.orders[index] === undefined) {
    return {ok: false, reason: 'unavailable'}
  }
  const held = timeline.pausedOrders ?? []
  const revision = timeline.revision + 1
  if (action === 'abandon') {
    const pausedOrders = held
      .filter((position) => position !== index)
      .map((position) => (position > index ? position - 1 : position))
    return {
      ok: true,
      timeline: {...timeline, pausedOrders, revision, state: cancelOrder(timeline.state, index)},
    }
  }
  const preview = previewOrders(timeline.state).orders[index]
  if (action === 'pause' && pendingOrderTasks(preview) === undefined) {
    return {ok: false, reason: 'unavailable'}
  }
  const pausedOrders =
    action === 'pause'
      ? [...new Set([...held, index])]
      : held.filter((position) => position !== index)
  return {ok: true, timeline: {...timeline, pausedOrders, revision}}
}

export const applyJourneyOrder = (
  timeline: JourneyTimeline,
  order: Order,
  hold = false,
): JourneyOrderResult => {
  const {clockAt} = timeline
  if (timeline.paused) {
    const result = queueOrder(timeline.state, order)
    return result.ok
      ? {ok: true, timeline: {...timeline, revision: timeline.revision + 1, state: result.state}}
      : result
  }
  const before = settleInterruptedCruise(timeline, order, clockAt)
  const result = executeOrder(before, order)
  if (!result.ok) {
    return result
  }
  const state = hold ? pauseNewTasks(before, result.state, order) : result.state
  return {ok: true, timeline: updateJourney(timeline, state, clockAt)}
}

export const setJourneyPaused = (timeline: JourneyTimeline, paused: boolean): JourneyTimeline => {
  const next = {...timeline, paused, revision: timeline.revision + 1}
  if (paused || timeline.state.orders.length === 0) {
    return next
  }
  return timeline.state.orders.reduce<JourneyTimeline>(
    (current, order, index) => {
      const result = applyJourneyOrder(current, order, timeline.pausedOrders?.includes(index))
      if (result.ok) {
        return result.timeline
      }
      const state = copyGame(current.state)
      record(state, FAILURE_MESSAGES[result.reason], 'warning')
      return {...current, state}
    },
    {...next, pausedOrders: [], state: {...next.state, orders: []}},
  )
}

export const createJourneyTimeline = (
  state: GameState,
  now: number,
  options: Partial<JourneyTiming> = {},
): JourneyTimeline => {
  const {dayMinutes = DEFAULT_JOURNEY_DAY, developmentSpeed = false} = options
  return updateJourney(
    {
      clockAt: now,
      cruise: {},
      dayMinutes,
      developmentSpeed,
      monthAt: now + monthMilliseconds(dayMinutes),
      paused: false,
      revision: 0,
      state,
      workAt: null,
    },
    state,
    now,
  )
}

export const nextJourneyEvent = (timeline: JourneyTimeline): number =>
  timeline.paused || timeline.state.phase === 'lost'
    ? Infinity
    : Math.min(
        timeline.monthAt,
        timeline.workAt ?? Infinity,
        ...Object.values(timeline.cruise).map(({endsAt}) => endsAt),
      )

export const advanceJourneyTimeline = (timeline: JourneyTimeline, now: number): JourneyTimeline => {
  let next = timeline
  for (let event = 0; event < MAX_EVENTS_PER_READ; event += 1) {
    const at = nextJourneyEvent(next)
    if (at > now) {
      return next
    }
    const due = Object.entries(next.cruise).filter(([, window]) => window.endsAt === at)
    let state = due.reduce(
      (current, [id, window]) => move(current, id, window.distance, 0),
      next.state,
    )
    const month = next.monthAt === at
    if (month) {
      state = advanceTurn(state, true)
    }
    const work = next.workAt === at
    if (work) {
      state = completeFastWork(state)
    }
    const pending = Object.fromEntries(
      Object.entries(next.cruise).filter(([, window]) => window.endsAt > at),
    )
    next = {
      ...next,
      ...(state.phase === 'lost' ? {cruise: {}, state} : scheduleCruise(state, pending, at, next)),
      monthAt: next.monthAt + (month ? monthMilliseconds(next.dayMinutes) : 0),
      revision: next.revision + 1,
      workAt: work ? null : next.workAt,
    }
  }
  return next
}

export const advanceObservedJourney = (
  timeline: JourneyTimeline,
  elapsed: number,
): JourneyTimeline => {
  if (elapsed === 0 || timeline.paused || timeline.state.phase === 'lost') {
    return timeline
  }
  const clockAt = timeline.clockAt + elapsed
  return advanceJourneyTimeline({...timeline, clockAt}, clockAt)
}
