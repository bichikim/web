import {type RoomTicket} from './protocol'

const recentKey = 'castline.recent-seats'
const recentLimit = 6
const tabKey = (code: string): string => `castline.seat.${code}`

function isTicket(value: unknown): value is RoomTicket {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof value.code === 'string' &&
    /^[A-Z2-9]{6}$/u.test(value.code) &&
    'side' in value &&
    (value.side === 'wizard' || value.side === 'opponent') &&
    'token' in value &&
    typeof value.token === 'string' &&
    /^[A-Za-z0-9_-]{32}$/u.test(value.token)
  )
}

export function restoreSeat(code: string): RoomTicket | null {
  try {
    const item: unknown = JSON.parse(sessionStorage.getItem(tabKey(code)) ?? 'null')
    return isTicket(item) && item.code === code ? item : null
  } catch {
    return null
  }
}

export function recentSeats(): readonly RoomTicket[] {
  try {
    const items: unknown = JSON.parse(sessionStorage.getItem(recentKey) ?? '[]')
    return Array.isArray(items) ? items.filter(isTicket) : []
  } catch {
    return []
  }
}

export function forgetTabSeat(seat: RoomTicket): void {
  try {
    if (restoreSeat(seat.code)?.token === seat.token) {
      sessionStorage.removeItem(tabKey(seat.code))
    }
  } catch {
    // Storage can be unavailable in a restricted browser context.
  }
}

export function forgetSeat(seat: RoomTicket): void {
  forgetTabSeat(seat)
  try {
    sessionStorage.setItem(
      recentKey,
      JSON.stringify(recentSeats().filter(({token}) => token !== seat.token)),
    )
  } catch {
    // Storage can be unavailable in a restricted browser context.
  }
}

export function saveSeat(seat: RoomTicket): void {
  try {
    sessionStorage.setItem(tabKey(seat.code), JSON.stringify(seat))
  } catch {
    // The live connection still works when storage is unavailable.
  }
  try {
    const latest = recentSeats().filter(({code}) => code !== seat.code)
    sessionStorage.setItem(recentKey, JSON.stringify([seat, ...latest].slice(0, recentLimit)))
  } catch {
    // The live connection still works when storage is unavailable.
  }
}
