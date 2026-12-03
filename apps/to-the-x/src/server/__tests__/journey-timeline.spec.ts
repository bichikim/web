import {describe, expect, it} from 'vitest'
import {createReadyGame} from '../../game/__tests__/fixtures/departure'
import {nearbySystem} from '../../game/__tests__/fixtures/nearby'
import {BALANCE} from '../../game/balance'
import {createGame} from '../../game/create'
import {cruiseDistance} from '../../game/cruise-distance'
import {
  cruiseFraction,
  dayMilliseconds,
  DEFAULT_JOURNEY_DAY,
  DEV_WORK_MILLISECONDS,
  journeyCalendarReading,
  journeyDate,
  journeyMonthMinute,
  monthMilliseconds,
  remainingTime,
} from '../../game/journey-time'
import {mothershipId} from '../../game/mothership-fleet'
import {executeOrder} from '../../game/orders'
import {decodeSave, encodeSave} from '../../game/save'
import {stationId} from '../../game/orbital-station'
import type {GameState, Order} from '../../game/types'
import {
  advanceJourneyTimeline,
  advanceObservedJourney,
  applyJourneyOrder,
  controlPendingOrder,
  createJourneyTimeline,
  setDevelopmentSpeed,
  setJourneyDayMinutes,
  setJourneyPaused,
  settleInterruptedCruise,
  updateJourney,
} from '../journey-timeline'

const start = createGame({cause: 'flare', seed: 731})
const MONTH_LENGTH = monthMilliseconds(DEFAULT_JOURNEY_DAY)
const apply = (state: GameState, order: Order) => {
  const result = executeOrder(state, order)
  if (!result.ok) {
    throw new Error(result.reason)
  }
  return result.state
}
const cruise = (distance: number, allocation: number, target = 'destination'): GameState => ({
  ...start,
  energy: 40,
  location: {
    allocation,
    distance,
    from: start.origin.planet,
    kind: 'cruise',
    system: start.origin.system,
    target,
  },
  mothership: {kind: 'ready'},
})

describe('journey timeline', () => {
  it('should retain calendar position and funded construction when changing pace', () => {
    const initial = createJourneyTimeline(apply(start, {type: 'mothership'}), 0, {dayMinutes: 10})
    const underway = advanceObservedJourney(initial, 18_215_007)
    expect(underway.state.mothership.kind).toBe('building')
    expect(underway.state.turn).toBe(2)

    const faster = setJourneyDayMinutes(underway, 1)
    const reading = (timeline: typeof initial) =>
      journeyCalendarReading(
        journeyMonthMinute({...timeline, serverNow: timeline.clockAt}, timeline.clockAt),
      )
    expect(reading(faster)).toEqual(reading(underway))
    expect(faster.state).toBe(underway.state)
    expect(faster.monthAt - faster.clockAt).toBeCloseTo((underway.monthAt - underway.clockAt) / 10)
    expect(
      advanceObservedJourney(faster, faster.monthAt - faster.clockAt).state.mothership.kind,
    ).toBe('ready')
  })

  it('should retain normal cruise position and prepaid energy when changing pace while paused', () => {
    const initial = createJourneyTimeline(cruise(1, 40), 0, {dayMinutes: 10})
    const paused = setJourneyPaused(advanceObservedJourney(initial, 900_007), true)
    const id = mothershipId(paused.state)
    const faster = setJourneyDayMinutes(paused, 1)
    expect(faster.state).toBe(paused.state)
    expect(faster.paused).toBe(true)
    expect(cruiseFraction(faster.cruise[id], faster.clockAt)).toBeCloseTo(
      cruiseFraction(paused.cruise[id], paused.clockAt),
    )
    expect(setJourneyDayMinutes(faster, 10).cruise[id].endsAt).toBeCloseTo(paused.cruise[id].endsAt)
    const arrived = advanceObservedJourney(
      setJourneyPaused(faster, false),
      faster.cruise[id].endsAt - faster.clockAt,
    )
    expect(arrived.state.location).toMatchObject({kind: 'orbit', planet: 'destination'})
    expect(arrived.state.energy).toBe(paused.state.energy)
  })

  it('should keep the two-second development timer while rescaling the calendar', () => {
    const building = createJourneyTimeline(apply(start, {type: 'mothership'}), 0, {
      developmentSpeed: true,
    })
    const moved = setJourneyDayMinutes(building, 10)
    expect(moved.workAt).toBe(building.workAt)
    const trip = createJourneyTimeline(cruise(1, 40), 0, {developmentSpeed: true})
    expect(setJourneyDayMinutes(trip, 10).cruise).toBe(trip.cruise)
  })
  it('should default new journeys to one real minute per game day', () => {
    const initial = createJourneyTimeline(start, 0)
    expect(initial.dayMinutes).toBe(1)
    expect(initial.monthAt).toBe(1_800_000)
  })

  it('should express short command durations in game hours and minutes', () => {
    expect(remainingTime(DEV_WORK_MILLISECONDS, 1)).toBe('48분')
    expect(remainingTime(DEV_WORK_MILLISECONDS, 10)).toBe('5분')
    expect(remainingTime(0.11 * dayMilliseconds(1), 1)).toBe('2시간 39분')
    expect(remainingTime(dayMilliseconds(1), 1)).toBe('1일')
  })

  it('should only schedule fast work after explicitly enabling development speed', () => {
    const working = createJourneyTimeline(apply(start, {type: 'mothership'}), 0)
    expect(working.workAt).toBeNull()
    const fast = setDevelopmentSpeed(working, true)
    expect(fast.workAt).toBe(DEV_WORK_MILLISECONDS)
    const normal = setDevelopmentSpeed(fast, false)
    expect(normal.workAt).toBeNull()
    expect(normal.monthAt).toBe(working.monthAt)
  })
  it('completes a development build within two seconds without advancing the calendar', () => {
    const timeline = createJourneyTimeline(start, 0, {developmentSpeed: true})
    const working = updateJourney(
      timeline,
      apply(start, {planet: stationId(start.origin.planet), type: 'mothership'}),
      100,
    )
    expect(
      advanceJourneyTimeline(working, 100 + DEV_WORK_MILLISECONDS - 1).state.mothership.kind,
    ).toBe('building')
    const completed = advanceJourneyTimeline(working, 100 + DEV_WORK_MILLISECONDS)
    expect(completed.state.mothership.kind).toBe('ready')
    expect(journeyDate(completed.state.turn)).toBe('0년 1월')
    expect(journeyDate(advanceJourneyTimeline(completed, MONTH_LENGTH).state.turn)).toBe('0년 2월')
  })
  it('schedules a short voyage with a floor of one tenth of a month', () => {
    const timeline = createJourneyTimeline(cruise(21, 40), 0)
    const id = mothershipId(timeline.state)
    const first = timeline.cruise[id]
    expect(first.endsAt).toBe(0.525 * MONTH_LENGTH)
    const state = {...timeline.state, energy: 40}
    const final = createJourneyTimeline(
      {
        ...state,
        location: {
          ...(state.location as Extract<GameState['location'], {kind: 'cruise'}>),
          distance: 1,
        },
      },
      0,
    )
    const minimum = MONTH_LENGTH / 10
    expect(final.cruise[id].endsAt).toBe(minimum)
    expect(advanceJourneyTimeline(final, minimum - 1).state.location.kind).toBe('cruise')
    expect(advanceJourneyTimeline(final, minimum).state.location).toMatchObject({
      kind: 'orbit',
      planet: 'destination',
    })
  })
  it('settles partial progress before pausing a voyage', () => {
    const source = start.planets[0]
    const target = {...source, id: 'destination', x: source.x + 40}
    const distance = cruiseDistance(source, target)
    const timeline = createJourneyTimeline(
      {...cruise(distance, 1), planets: [...start.planets, target]},
      0,
    )
    const id = mothershipId(timeline.state)
    const window = timeline.cruise[id]
    expect(window.arrivalAt).toBe(distance * MONTH_LENGTH)
    const order = {action: 'pause', task: 'travel', type: 'task-control'} as const
    const interrupted = settleInterruptedCruise(timeline, order, window.endsAt / 2)
    const paused = updateJourney(timeline, apply(interrupted, order), window.endsAt / 2)
    expect(paused.state.location).toMatchObject({distance: distance - 0.5, kind: 'cruise'})
    expect(paused.cruise[id]).toBeUndefined()
  })
  it('charges warp energy and arrives without advancing the calendar', () => {
    const ready = createReadyGame({cause: 'flare', seed: 731})
    const target = nearbySystem(ready)
    const state = {
      ...ready,
      energy: BALANCE.warpStartEnergy,
      routes: [{from: ready.origin.system, progress: 20, required: 20, to: target}],
    }
    const initial = createJourneyTimeline(state, 0)
    const paused = setJourneyPaused(initial, true)
    const queued = applyJourneyOrder(paused, {force: false, target, type: 'warp'})
    if (!queued.ok) {
      throw new Error(queued.reason)
    }
    expect(queued.timeline.state.location).toEqual(state.location)
    expect(queued.timeline.state.energy).toBe(BALANCE.warpStartEnergy)
    const arrived = setJourneyPaused(queued.timeline, false)
    expect(arrived.state.orders).toEqual([])
    expect(arrived.state.location).toMatchObject({kind: 'orbit', system: target})
    expect(arrived.state.turn).toBe(state.turn)
    expect(arrived.state.energy).toBe(0)
    expect(arrived.cruise).toEqual({})
  })
})

it('should preserve time remaining on the calendar and all work during a manual pause', () => {
  const initial = createJourneyTimeline(start, 100, {developmentSpeed: true})
  const ordered = apply(start, {planet: stationId(start.origin.planet), type: 'mothership'})
  const working = updateJourney(initial, ordered, initial.clockAt)
  const elapsed = advanceObservedJourney(working, 500)
  const paused = advanceObservedJourney({...elapsed, paused: true}, 20 * MONTH_LENGTH)
  expect(paused).toMatchObject({clockAt: 600, state: {mothership: {kind: 'building'}, turn: 1}})
  const resumed = advanceObservedJourney({...paused, paused: false}, DEV_WORK_MILLISECONDS - 500)
  expect(resumed.state.mothership.kind).toBe('ready')
  expect(resumed.state.turn).toBe(1)
  expect(advanceObservedJourney(resumed, MONTH_LENGTH - DEV_WORK_MILLISECONDS).state.turn).toBe(2)
})

it('should keep a cruise at the same point until play resumes', () => {
  const launched = createJourneyTimeline(cruise(1, 40), 0)
  const underway = advanceObservedJourney(launched, MONTH_LENGTH / 20)
  const paused = {...underway, paused: true}
  expect(advanceObservedJourney(paused, MONTH_LENGTH)).toBe(paused)
  const arrived = advanceObservedJourney({...paused, paused: false}, MONTH_LENGTH / 20)
  expect(arrived.state.location).toMatchObject({kind: 'orbit', planet: 'destination'})
})

it('should register work during pause and start its timer at resume', () => {
  const initial = createJourneyTimeline(start, 0, {developmentSpeed: true})
  const paused = setJourneyPaused(initial, true)
  const queued = applyJourneyOrder(paused, {
    planet: stationId(start.origin.planet),
    type: 'mothership',
  })
  if (!queued.ok) {
    throw new Error(queued.reason)
  }
  expect(queued.timeline.state.mothership.kind).toBe('unbuilt')
  expect(queued.timeline.workAt).toBeNull()
  expect(advanceObservedJourney(queued.timeline, MONTH_LENGTH)).toBe(queued.timeline)
  const resumed = setJourneyPaused(queued.timeline, false)
  expect(resumed.state.mothership.kind).toBe('building')
  expect(resumed.workAt).toBe(DEV_WORK_MILLISECONDS)
  expect(advanceObservedJourney(resumed, DEV_WORK_MILLISECONDS).state.mothership.kind).toBe('ready')
})

it('should let a registered construction be held or abandoned before play resumes', () => {
  const initial = createJourneyTimeline(start, 0, {developmentSpeed: true})
  const queued = applyJourneyOrder(setJourneyPaused(initial, true), {type: 'mothership'})
  if (!queued.ok) {
    throw new Error(queued.reason)
  }
  const removed = controlPendingOrder(queued.timeline, 0, 'abandon')
  if (!removed.ok) {
    throw new Error(removed.reason)
  }
  const empty = setJourneyPaused(removed.timeline, false)
  expect(empty.state).toEqual(start)
  expect(empty.workAt).toBeNull()
  const held = controlPendingOrder(queued.timeline, 0, 'pause')
  if (!held.ok) {
    throw new Error(held.reason)
  }
  const waiting = setJourneyPaused(held.timeline, false)
  expect(waiting.state.mothership.kind).toBe('building')
  expect(waiting.state.pausedTasks).toContain('mothership')
  expect(waiting.workAt).toBeNull()
})

it('should preserve partially completed cruise distance and refund the unpaid remainder on standalone restore', () => {
  const target = start.planets.find((planet) => planet.id !== start.origin.planet)!.id
  const initial = createJourneyTimeline({...cruise(10, 10, target), energy: 20}, 0)
  const id = mothershipId(initial.state)
  const elapsed = initial.cruise[id].endsAt / 4
  const current = advanceObservedJourney(initial, elapsed)
  const saved = decodeSave(encodeSave(current.state, {...current, serverNow: current.clockAt}))!
  expect(saved.location).toMatchObject({distance: 7.5, kind: 'cruise'})
  const restored = createJourneyTimeline(saved, 0)
  expect(restored.state.energy).toBe(10)
  const arrived = advanceObservedJourney(restored, restored.cruise[id].endsAt)
  expect(arrived.state.location).toMatchObject({kind: 'orbit', planet: target})
  expect(arrived.state.energy).toBe(10)
})
