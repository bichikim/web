import {describe, expect, it} from 'vitest'
import {allowsRoomOrigin, allowsRoomTransport, requireTlsForBind} from '../transport'

describe('room transport', () => {
  it.each(['127.0.0.1', '::1', 'localhost'])('should allow a local HTTP bind at %s', (host) => {
    expect(() => requireTlsForBind(host, false)).not.toThrow()
  })

  it.each(['0.0.0.0', '::', '192.0.2.1'])('should require TLS for bind address %s', (host) => {
    expect(() => requireTlsForBind(host, false)).toThrow('CASTLINE_TLS_CERT')
    expect(() => requireTlsForBind(host, true)).not.toThrow()
  })

  it('should allow room creation only for matching browser origins', () => {
    const host = 'castline.example:8443'
    const socket = {encrypted: true}
    expect(allowsRoomOrigin({host, origin: 'https://castline.example:8443'}, socket)).toBe(true)
    expect(allowsRoomOrigin({host, origin: 'http://castline.example:8443'}, socket)).toBe(false)
    expect(allowsRoomOrigin({host, origin: 'https://castline.example'}, socket)).toBe(false)
    expect(allowsRoomOrigin({host, origin: 'https://other.example'}, socket)).toBe(false)
    expect(allowsRoomOrigin({host, origin: 'null'}, socket)).toBe(false)
    expect(allowsRoomOrigin({origin: 'https://castline.example'}, socket)).toBe(false)
    expect(allowsRoomOrigin({host}, socket)).toBe(true)
  })

  it('should allow TLS and loopback sockets and reject external plaintext', () => {
    expect(allowsRoomTransport({localAddress: '::ffff:127.0.0.1'})).toBe(true)
    expect(allowsRoomTransport({localAddress: '192.0.2.1'})).toBe(false)
    expect(allowsRoomTransport({encrypted: true, localAddress: '192.0.2.1'})).toBe(true)
  })
})
