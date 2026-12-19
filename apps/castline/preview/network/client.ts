import {
  type DuelReplay,
  type ReplaySummary,
  type RoomLinks,
  type RoomResponse,
  type RoomSnapshot,
  type RoomTicket,
} from './protocol'

const forbidden = 403
const notFound = 404
import {type TacticSubmission} from '../tactics/source'

export class RoomError extends Error {
  readonly issue: RoomResponse['issue']

  constructor(
    message: string,
    issue?: RoomResponse['issue'],
    readonly status?: number,
  ) {
    super(message)
    this.issue = issue
  }
}

async function post<T>(
  path: string,
  data: Readonly<Record<string, unknown>> = {},
  token?: string,
): Promise<T> {
  const response = await fetch(path, {
    body: JSON.stringify(data),
    headers: {
      ...(token ? {authorization: `Bearer ${token}`} : {}),
      'content-type': 'application/json',
    },
    method: 'POST',
  })
  const result = await response.json()
  if (!response.ok) {
    throw new RoomError(
      result.message ?? result.issue?.message ?? '대결방과 연결할 수 없습니다.',
      result.issue,
      response.status,
    )
  }
  return result as T
}

export const inviteLink = (code: string): string => {
  const url = new URL(location.pathname, location.origin)
  url.searchParams.set('room', code)
  return url.href
}

export const agentGuideLink = (code?: string): string =>
  new URL(code ? `/api/rooms/${code}/agent.md` : '/agent.md', location.origin).href
export const mcpLink = (): string => new URL('/mcp', location.origin).href
export const watchLink = (key: string): string => new URL(`/?watch=${key}`, location.origin).href
export const watchKeyFromUrl = (): string | null => new URL(location.href).searchParams.get('watch')

export const openRoom = (): Promise<RoomTicket> => post('/api/rooms')
export const claimRoom = (code: string, key: string): Promise<RoomTicket> =>
  post(`/api/rooms/${code}/claim`, {key})
export const resumeRoom = (code: string, key: string): Promise<RoomTicket> =>
  post(`/api/rooms/${code}/resume`, {key})

async function get<T>(path: string, token?: string): Promise<T> {
  const response = await fetch(path, {
    headers: token === undefined ? {} : {authorization: `Bearer ${token}`},
  })
  if (!response.ok) {
    const issue: RoomResponse = await response.json()
    throw new RoomError(
      issue.message ?? '대결방 정보를 불러오지 못했습니다.',
      issue.issue,
      response.status,
    )
  }
  return response.json() as Promise<T>
}

const getRoomData = <T>(seat: RoomTicket, path: string): Promise<T> =>
  get(`/api/rooms/${seat.code}/${path}`, seat.token)

export const getRoomLinks = (seat: RoomTicket): Promise<RoomLinks> => getRoomData(seat, 'links')

export const roomEntry = (code: string): Promise<{full: boolean; watchPath: string}> =>
  get(`/api/rooms/${code}/entry`)

export async function checkWatch(key: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{32}$/u.test(key)) {
    throw new RoomError('관전 링크를 확인하세요.')
  }
  await get(`/api/watch/${key}`)
}

export async function takeControl(seat: RoomTicket): Promise<void> {
  await post(`/api/rooms/${seat.code}/control`, {}, seat.token)
}

export const listReplays = (seat: RoomTicket): Promise<{replays: readonly ReplaySummary[]}> =>
  getRoomData(seat, 'replays')

export const getReplay = (seat: RoomTicket, id: number): Promise<DuelReplay> =>
  getRoomData(seat, `replay?id=${id}`)

export const makeReplayAccess = (seat: RoomTicket, id: number): Promise<{replayToken: string}> =>
  post(`/api/rooms/${seat.code}/replay-access`, {id}, seat.token)

export async function checkSeat(seat: RoomTicket): Promise<boolean> {
  const response = await fetch(`/api/rooms/${seat.code}/seat`, {
    headers: {authorization: `Bearer ${seat.token}`},
  })
  if (response.status === notFound || response.status === forbidden) {
    return false
  }
  if (!response.ok) {
    throw new RoomError('대결방에 다시 연결할 수 없습니다.')
  }
  return true
}

function subscribeAt(
  url: URL,
  snapshot: (value: RoomSnapshot) => void,
  status: (online: boolean) => void,
): () => void {
  const stream = new EventSource(url)
  let renewing = false
  stream.addEventListener('renew', () => {
    renewing = true
  })
  stream.onopen = () => {
    renewing = false
    status(true)
  }
  stream.onerror = () => {
    if (!renewing || stream.readyState === EventSource.CLOSED) {
      status(false)
    }
    renewing = false
  }
  stream.onmessage = (event: MessageEvent<string>) =>
    snapshot(JSON.parse(event.data) as RoomSnapshot)
  return () => stream.close()
}

export function subscribe(
  seat: RoomTicket,
  snapshot: (value: RoomSnapshot) => void,
  status: (online: boolean) => void,
): () => void {
  const url = new URL(`/api/rooms/${seat.code}/events`, location.origin)
  url.searchParams.set('session', seat.token)
  return subscribeAt(url, snapshot, status)
}

export const subscribeWatch = (
  key: string,
  snapshot: (value: RoomSnapshot) => void,
  status: (online: boolean) => void,
): (() => void) =>
  subscribeAt(new URL(`/api/watch/${key}/events`, location.origin), snapshot, status)

export async function sendOrder(
  seat: RoomTicket,
  revision: number,
  submission: TacticSubmission,
): Promise<void> {
  await post(`/api/rooms/${seat.code}/submit`, {...submission, revision}, seat.token)
}

export async function resetRoom(seat: RoomTicket): Promise<void> {
  await post(`/api/rooms/${seat.code}/reset`, {}, seat.token)
}
