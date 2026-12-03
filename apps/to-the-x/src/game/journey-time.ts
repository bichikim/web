export const SECOND_MILLISECONDS = 1000
export const DAYS_PER_MONTH = 30
export const DEFAULT_JOURNEY_DAY = 1
export const LEGACY_JOURNEY_DAY = 10
export const JOURNEY_DAY_MINUTES = [DEFAULT_JOURNEY_DAY, LEGACY_JOURNEY_DAY] as const
export type JourneyDayMinutes = (typeof JOURNEY_DAY_MINUTES)[number]
const SECONDS_PER_MINUTE = 60
const MINUTE_MILLISECONDS = SECONDS_PER_MINUTE * SECOND_MILLISECONDS
export const dayMilliseconds = (dayMinutes: JourneyDayMinutes): number =>
  dayMinutes * MINUTE_MILLISECONDS
export const monthMilliseconds = (dayMinutes: JourneyDayMinutes): number =>
  dayMilliseconds(dayMinutes) * DAYS_PER_MONTH
export const DEV_WORK_MILLISECONDS = 2_000
export const MIN_CRUISE_MONTHS = 0.1

const MONTHS_PER_YEAR = 12
const HOURS_PER_DAY = 24
const MINUTES_PER_HOUR = 60
const MINUTES_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR
const MINUTES_PER_MONTH = DAYS_PER_MONTH * MINUTES_PER_DAY
const CLOCK_DIGITS = 2
export const journeyDate = (turn: number): string => {
  const elapsed = Math.max(0, turn - 1)
  return `${Math.floor(elapsed / MONTHS_PER_YEAR)}년 ${(elapsed % MONTHS_PER_YEAR) + 1}월`
}

export const DAILY_DECIMALS = 3
export const dailyRate = (amountPerMonth: number): number => amountPerMonth / DAYS_PER_MONTH
const dailyNumber = new Intl.NumberFormat('ko-KR', {maximumFractionDigits: DAILY_DECIMALS})
const signedDailyNumber = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: DAILY_DECIMALS,
  signDisplay: 'always',
})
export const formatDailyRate = (amountPerMonth: number, signed = false): string =>
  `${(signed ? signedDailyNumber : dailyNumber).format(dailyRate(amountPerMonth))}/일`

export const remainingTime = (milliseconds: number, dayMinutes: JourneyDayMinutes): string => {
  const days = Math.max(0, milliseconds / dayMilliseconds(dayMinutes))
  const minutes = Math.ceil(days * MINUTES_PER_DAY)
  if (minutes >= MINUTES_PER_DAY) {
    return `${dailyNumber.format(Math.ceil(days))}일`
  }
  const hours = Math.floor(minutes / MINUTES_PER_HOUR)
  const remainder = minutes % MINUTES_PER_HOUR
  if (hours === 0) {
    return `${minutes}분`
  }
  return remainder === 0 ? `${hours}시간` : `${hours}시간 ${remainder}분`
}

export interface CruiseWindow {
  readonly arrivalAt: number
  readonly energy: number
  readonly startedAt: number
  readonly endsAt: number
  readonly distance: number
}

export interface JourneyClock {
  readonly dayMinutes: JourneyDayMinutes
  readonly developmentSpeed: boolean
  readonly monthAt: number
  readonly serverNow: number
  readonly receivedAt?: number
  readonly paused?: boolean
  readonly pausedOrders?: readonly number[]
  readonly workAt: number | null
  readonly cruise: Readonly<Record<string, CruiseWindow>>
}

export const journeyNow = (clock: JourneyClock, wallTime = Date.now()): number =>
  clock.serverNow + (clock.paused ? 0 : wallTime - (clock.receivedAt ?? clock.serverNow))

export const journeyDayNumber = (month: number, day = 1): number =>
  Math.max(0, month - 1) * DAYS_PER_MONTH + day

export const daysUntil = (months: number, day = 1): number =>
  Math.max(0, months * DAYS_PER_MONTH - day + 1)

export const journeyMonthMinute = (clock: JourneyClock, wallTime = Date.now()): number => {
  const elapsed =
    journeyNow(clock, wallTime) - (clock.monthAt - monthMilliseconds(clock.dayMinutes))
  const minute = Math.floor((elapsed * MINUTES_PER_DAY) / dayMilliseconds(clock.dayMinutes))
  return Math.max(0, Math.min(MINUTES_PER_MONTH - 1, minute))
}

export const journeyCalendarReading = (monthMinute: number) => {
  const dayMinute = monthMinute % MINUTES_PER_DAY
  const hour = Math.floor(dayMinute / MINUTES_PER_HOUR)
  const minute = dayMinute % MINUTES_PER_HOUR
  return {
    day: Math.floor(monthMinute / MINUTES_PER_DAY) + 1,
    time: [hour, minute].map((value) => String(value).padStart(CLOCK_DIGITS, '0')).join(':'),
  }
}

export const cruiseFraction = (window: CruiseWindow, now: number): number =>
  Math.min(1, Math.max(0, (now - window.startedAt) / (window.endsAt - window.startedAt)))

export const cruiseLegMilliseconds = (
  distance: number,
  allocation: number,
  speed: number,
  dayMinutes: JourneyDayMinutes,
): number =>
  Math.ceil(
    monthMilliseconds(dayMinutes) * Math.max(MIN_CRUISE_MONTHS, distance / (allocation * speed)),
  )

export const cruiseDurationMilliseconds = (
  distance: number,
  allocation: number,
  speed: number,
  dayMinutes: JourneyDayMinutes,
): number => {
  const monthlyDistance = allocation * speed
  const months = Math.floor(distance / monthlyDistance)
  const partial = distance - months * monthlyDistance
  return (
    months * monthMilliseconds(dayMinutes) +
    (partial > 0 ? cruiseLegMilliseconds(partial, allocation, speed, dayMinutes) : 0)
  )
}
