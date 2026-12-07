import type {IncomingMessage} from 'node:http'
import {isIP} from 'node:net'

const IPV6_GROUP_COUNT = 8
const IPV6_PREFIX_GROUP_COUNT = 4
const HEXADECIMAL = 16
const IPV4_BYTE_RANGE = 256
const IPV4 = 4
const IPV6 = 6

const ipv6Caller = (address: string): string => {
  const [unscoped] = address.split('%', 1)
  const canonical = new URL(`http://[${unscoped}]/`).hostname.slice(1, -1)
  const [leading, trailing] = canonical.split('::')
  const first = leading === '' ? [] : leading.split(':')
  const last = trailing === undefined || trailing === '' ? [] : trailing.split(':')
  const groups = [
    ...first,
    ...Array<string>(IPV6_GROUP_COUNT - first.length - last.length).fill('0'),
    ...last,
  ]
  const [one, two, three, four, five, six, seven, eight] = groups
  if ([one, two, three, four, five].every((group) => group === '0') && six === 'ffff') {
    return [seven, eight]
      .map((group) => Number.parseInt(group, HEXADECIMAL))
      .flatMap((part) => [Math.floor(part / IPV4_BYTE_RANGE), part % IPV4_BYTE_RANGE])
      .join('.')
  }
  return groups.slice(0, IPV6_PREFIX_GROUP_COUNT).join(':')
}

/** The loopback-only API accepts a proxy address only when the operator opts in. */
export const journeyCaller = (
  request: IncomingMessage,
  trustProxy: boolean,
): string | undefined => {
  const value = trustProxy ? request.headers['x-real-ip'] : request.socket.remoteAddress
  if (typeof value !== 'string') {
    return undefined
  }
  switch (isIP(value)) {
    case IPV4:
      return value
    case IPV6:
      return ipv6Caller(value)
    default:
      return undefined
  }
}
