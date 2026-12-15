import {type IncomingHttpHeaders, type IncomingMessage, type ServerResponse} from 'node:http'
import {isIPv4, isIPv6, SocketAddress} from 'node:net'

const HTTP_FORBIDDEN = 403
const HTTP_UNSUPPORTED_MEDIA_TYPE = 415
const IPV6_FIELDS = 8
const IPV6_CALLER_PREFIX_FIELDS = 4
const HOST_AUTHORITY = /^(?:\[[0-9a-f:.]+\]|[a-z0-9][a-z0-9.-]*)(?::[0-9]+)?$/iu

export const jsonHeaders = {
  'cache-control': 'no-store',
  'content-type': 'application/json; charset=utf-8',
}

export const sameOriginFrameHeaders = {
  'content-security-policy': "frame-ancestors 'self'",
  'x-frame-options': 'SAMEORIGIN',
}

interface RelayedPeer {
  readonly address: string
  readonly origin: string
}

const relayedPeers = new WeakMap<IncomingMessage, RelayedPeer>()

export function acceptVercelPeer(request: IncomingMessage): boolean {
  const {host} = request.headers
  const address = request.headers['x-vercel-forwarded-for']
  if (
    request.headers['x-forwarded-proto'] !== 'https' ||
    typeof host !== 'string' ||
    typeof address !== 'string'
  ) {
    return false
  }
  const origin = `https://${host}`
  const url = URL.parse(origin)
  if (
    url?.protocol !== 'https:' ||
    url.origin !== origin ||
    hostName(url.host) === undefined ||
    (!isIPv4(address) && !isIPv6(address))
  ) {
    return false
  }
  relayedPeers.set(request, {address, origin})
  return true
}

export function roomOrigin(request: IncomingMessage): string {
  const {socket} = request
  const scheme = 'encrypted' in socket && socket.encrypted ? 'https' : 'http'
  return relayedPeers.get(request)?.origin ?? `${scheme}://${request.headers.host ?? '127.0.0.1'}`
}

export function roomCaller(request: IncomingMessage): string {
  return callerNetwork(relayedPeers.get(request)?.address ?? request.socket.remoteAddress)
}

export function hasRelayedPeer(request: IncomingMessage): boolean {
  return relayedPeers.has(request)
}

export function allowsRequestOrigin(request: IncomingMessage): boolean {
  const {headers, socket} = request
  const peer = relayedPeers.get(request)
  return peer
    ? headers.origin === undefined || headers.origin === peer.origin
    : allowsRoomOrigin(headers, socket)
}

export function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, jsonHeaders)
  response.end(JSON.stringify(value))
}

export function callerNetwork(address: string | undefined): string {
  if (address === undefined || !isIPv6(address)) {
    return address ?? ''
  }
  const canonical = socketHostName(address)
  if (isIPv4(canonical)) {
    return canonical
  }

  const [start, end] = canonical.split('::')
  const first = start ? start.split(':') : []
  const last = end ? end.split(':') : []
  const zeros = Array<string>(IPV6_FIELDS - first.length - last.length).fill('0')
  const prefix = [...first, ...zeros, ...last].slice(0, IPV6_CALLER_PREFIX_FIELDS).join(':')
  return `${prefix}::/64`
}

function loopback(address: string | undefined): boolean {
  if (address === undefined) {
    return false
  }
  const host = address.toLowerCase().replace(/^::ffff:/u, '')
  return host === '::1' || (isIPv4(host) && host.startsWith('127.'))
}

export function requireTlsForBind(host: string, configured: boolean): void {
  if (!configured && host.toLowerCase() !== 'localhost' && !loopback(host)) {
    throw new Error('외부 주소에 바인딩하려면 CASTLINE_TLS_CERT와 CASTLINE_TLS_KEY를 설정하세요.')
  }
}

interface RoomSocket {
  readonly localAddress?: string
  readonly encrypted?: boolean
}

function hostName(authority: string): string | undefined {
  if (!HOST_AUTHORITY.test(authority)) {
    return undefined
  }
  const name = URL.parse(`http://${authority}`)?.hostname
  if (name?.startsWith('[')) {
    return socketHostName(name.slice(1, -1))
  }
  return name?.replace(/\.$/u, '')
}

function socketHostName(address: string): string {
  if (!isIPv6(address)) {
    return address
  }
  const {address: canonical} = new SocketAddress({address, family: 'ipv6'})
  return canonical.replace(/^::ffff:(?=[0-9]+\.)/u, '')
}

export function roomHostPolicy(hostNames: readonly string[]) {
  const allowed = new Set(
    hostNames.map((value) => {
      const name = value.trim()
      return isIPv6(name) ? socketHostName(name) : hostName(name)
    }),
  )
  return (authority: string | undefined, socket: RoomSocket): boolean => {
    const name = authority === undefined ? undefined : hostName(authority)
    if (name === undefined) {
      return false
    }
    const local = socket.localAddress
    return (
      allowed.has(name) ||
      (local !== undefined && name === socketHostName(local)) ||
      (loopback(local) && (name === 'localhost' || loopback(name)))
    )
  }
}

export function allowsRoomTransport(socket: RoomSocket): boolean {
  return socket.encrypted === true || loopback(socket.localAddress)
}

export function allowsRoomOrigin(
  {host, origin}: Pick<IncomingHttpHeaders, 'host' | 'origin'>,
  socket: RoomSocket,
): boolean {
  if (origin === undefined) {
    return true
  }
  if (host === undefined) {
    return false
  }
  const scheme = socket.encrypted === true ? 'https' : 'http'
  return URL.parse(`${scheme}://${host}`)?.origin === origin
}

export function roomMutationIssue(request: IncomingMessage) {
  if (!allowsRequestOrigin(request)) {
    return {message: 'Castline 페이지에서 요청하세요.', status: HTTP_FORBIDDEN}
  }
  const mediaType = request.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase()
  return mediaType === 'application/json'
    ? null
    : {message: '대결방 변경에는 JSON 요청이 필요합니다.', status: HTTP_UNSUPPORTED_MEDIA_TYPE}
}
