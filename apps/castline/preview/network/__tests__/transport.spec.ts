import {describe, expect, it} from 'vitest'
import {
  allowsRoomOrigin,
  allowsRoomTransport,
  callerNetwork,
  requireTlsForBind,
  roomHostPolicy,
} from '../transport'

describe('room transport', () => {
  it.each([
    ['192.0.2.1', '192.0.2.1'],
    ['::ffff:192.0.2.1', '192.0.2.1'],
    ['0:0:0:0:0:FFFF:C000:201', '192.0.2.1'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001::a:1:2:3:4', '2001:0:0:a::/64'],
    ['2001:0DB8:0:0::2', '2001:db8:0:0::/64'],
    ['fe80::1%en0', 'fe80:0:0:0::/64'],
  ])('should resolve %s to the caller network %s', (address, network) => {
    expect(callerNetwork(address)).toBe(network)
  })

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

  it('should allow a configured HTTPS host and the interface address', () => {
    const allowsHost = roomHostPolicy([' Castline.Example '])
    const socket = {encrypted: true, localAddress: '::ffff:192.0.2.10'}
    expect(allowsHost('CASTLINE.example:8443', socket)).toBe(true)
    expect(allowsHost('192.0.2.10:8443', socket)).toBe(true)
    expect(allowsHost('unconfigured.example:8443', socket)).toBe(false)
    expect(allowsHost('192.0.2.11:8443', socket)).toBe(false)
  })

  it('should validate an HTTP authority before matching a loopback host', () => {
    const allowsHost = roomHostPolicy([])
    const socket = {localAddress: '::1'}
    expect(allowsHost('[0:0:0:0:0:0:0:1]:4197', socket)).toBe(true)
    expect(allowsHost('localhost.:4197', socket)).toBe(true)
    expect(allowsHost('localhost:99999', socket)).toBe(false)
    expect(allowsHost('localhost/', socket)).toBe(false)
    expect(allowsHost(undefined, socket)).toBe(false)
  })

  it('should allow TLS and loopback sockets and reject external plaintext', () => {
    expect(allowsRoomTransport({localAddress: '::ffff:127.0.0.1'})).toBe(true)
    expect(allowsRoomTransport({localAddress: '192.0.2.1'})).toBe(false)
    expect(allowsRoomTransport({encrypted: true, localAddress: '192.0.2.1'})).toBe(true)
  })
})
