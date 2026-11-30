import {describe, expect, it} from 'vitest'
import {allowsRoomTransport, requireTlsForBind} from '../transport'

describe('room transport', () => {
  it.each(['127.0.0.1', '::1', 'localhost'])('should allow a local HTTP bind at %s', (host) => {
    expect(() => requireTlsForBind(host, false)).not.toThrow()
  })

  it.each(['0.0.0.0', '::', '192.0.2.1'])('should require TLS for bind address %s', (host) => {
    expect(() => requireTlsForBind(host, false)).toThrow('CASTLINE_TLS_CERT')
    expect(() => requireTlsForBind(host, true)).not.toThrow()
  })

  it('should allow TLS and loopback sockets and reject external plaintext', () => {
    expect(allowsRoomTransport({localAddress: '::ffff:127.0.0.1'})).toBe(true)
    expect(allowsRoomTransport({localAddress: '192.0.2.1'})).toBe(false)
    expect(allowsRoomTransport({encrypted: true, localAddress: '192.0.2.1'})).toBe(true)
  })
})
