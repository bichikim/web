import type {PackedBufferResponse} from './types'

export const encodeWorkerValue = (_key: string, value: unknown): unknown => {
  if (value instanceof Map) {
    return {__poffoMap: [...value]}
  }
  if (ArrayBuffer.isView(value)) {
    if (value instanceof DataView) {
      throw new TypeError('DataView is not a playback sample buffer')
    }
    return {
      __poffoTyped:
        value instanceof Float32Array
          ? Array.from(value)
          : Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)),
    }
  }
  if (value instanceof ArrayBuffer) {
    return undefined
  }
  if (value === undefined) {
    return {__poffoUndefined: true}
  }
  return Object.is(value, -0) ? {__poffoNumber: '-0'} : value
}
const isEntries = (value: unknown): value is ReadonlyArray<readonly [unknown, unknown]> =>
  Array.isArray(value) &&
  value.every((entry: unknown) => Array.isArray(entry) && entry.length === 2)
type WireContainer = Record<string, unknown> | unknown[]

const isContainer = (value: unknown): value is WireContainer =>
  typeof value === 'object' && value !== null

const decodeMarker = (value: Record<string, unknown>): unknown => {
  if ('__poffoMap' in value && Object.keys(value).length === 1 && isEntries(value.__poffoMap)) {
    return new Map(value.__poffoMap)
  }
  if (
    '__poffoUndefined' in value &&
    value.__poffoUndefined === true &&
    Object.keys(value).length === 1
  ) {
    return undefined
  }
  if ('__poffoNumber' in value && value.__poffoNumber === '-0' && Object.keys(value).length === 1) {
    return -0
  }
  return value
}

export const decodeWorkerResponse = (source: string): PackedBufferResponse => {
  const undefinedFields: Array<readonly [object, string | number]> = []

  const reviveChild = <Key extends string | number>(target: Record<Key, unknown>, key: Key) => {
    const value = target[key]
    if (!isContainer(value)) {
      return
    }
    const decoded = reviveContainer(value)
    if (decoded === undefined) {
      delete target[key]
      undefinedFields.push([target, key])
    } else if (decoded !== value) {
      target[key] = decoded
    }
  }

  const reviveContainer = (value: WireContainer): unknown => {
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index += 1) {
        reviveChild(value, index)
      }
      return value
    }
    for (const key of Object.keys(value)) {
      reviveChild(value, key)
    }
    return decodeMarker(value)
  }

  // Parse primitive values in the JSON engine and only descend into possible marker objects.
  const parsed: unknown = JSON.parse(source)
  const response = isContainer(parsed) ? reviveContainer(parsed) : parsed
  // Restore explicit undefined keys after marker recognition, matching JSON reviver order.
  for (const [target, key] of undefinedFields) {
    Object.defineProperty(target, key, {
      configurable: true,
      enumerable: true,
      value: undefined,
      writable: true,
    })
  }
  return response as PackedBufferResponse
}
