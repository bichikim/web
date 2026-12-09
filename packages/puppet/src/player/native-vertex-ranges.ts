export interface NativeVertexPatch {
  readonly base: symbol | undefined
  readonly ranges: Uint32Array
  readonly revision: symbol
}

/** Copies validated native ranges into a buffer containing their base revision. */
export const applyNativeVertexRanges = (ranges: Uint32Array, destination: Uint32Array): void => {
  let index = 0
  while (index < ranges.length) {
    const start = ranges[index]!
    const count = ranges[index + 1]!
    const offset = index + 2
    destination.set(ranges.subarray(offset, offset + count), start)
    index = offset + count
  }
}
