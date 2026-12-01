/** @vitest-environment node */
import {expect, test} from 'vitest'
import {getLoopbackPort, getOriginPath} from '../proxy-target.mjs'

test('should accept the loopback descriptor written by Poffo', () => {
  expect(getLoopbackPort('http://127.0.0.1:4312')).toBe(4312)
})

test.each([
  'https://127.0.0.1:4312',
  'http://localhost:4312',
  'http://127.0.0.1:0',
  'http://127.0.0.1:65536',
  'http://127.0.0.1:4312/editor',
])('should reject an unexpected upstream descriptor %s', (value) =>
  expect(() => getLoopbackPort(value)).toThrow('loopback'),
)

test('should preserve the origin path, query and escaping', () => {
  const route = '/api/events?name=hello%20world'
  expect(getOriginPath(route)).toBe(route)
})

test.each([undefined, '', '*', 'api/events', '/with space', '/with\\separator', '/#fragment'])(
  'should reject a request target outside the origin-path contract %s',
  (value) => expect(getOriginPath(value)).toBeUndefined(),
)
