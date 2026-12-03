import {type IncomingHttpHeaders} from 'node:http'
import {isIPv4} from 'node:net'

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
