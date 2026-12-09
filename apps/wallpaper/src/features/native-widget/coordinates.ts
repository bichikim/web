import {applyNativeVertexRanges, type NativeVertexPatch} from '@winter-love/puppet/native'

/** Applies indexed ranges as raw Float32 words, including signed zero and NaN payloads. */
export const createCoordinateReceiver = () => {
  let previous: Uint32Array | undefined
  let revision: symbol | undefined
  return {
    apply(delta: Uint32Array, destination: ArrayBuffer): NativeVertexPatch {
      const output = new Uint32Array(destination)
      const initial = previous?.length !== output.length
      if (
        initial &&
        output.length > 0 &&
        (delta.length !== output.length + 2 || delta[0] !== 0 || delta[1] !== output.length)
      ) {
        throw new Error('Missing initial native coordinates')
      }
      let index = 0
      while (index < delta.length) {
        const start = delta[index]
        const count = delta[index + 1]
        index += 2
        if (
          start === undefined ||
          count === undefined ||
          index + count > delta.length ||
          start + count > output.length
        ) {
          throw new Error('Incomplete native coordinate range')
        }
        index += count
      }
      if (!initial && previous !== undefined && previous.buffer !== destination) {
        output.set(previous)
      }
      applyNativeVertexRanges(delta, output)
      const patch = {base: initial ? undefined : revision, ranges: delta, revision: Symbol()}
      revision = patch.revision
      previous = output
      return patch
    },
    clear() {
      previous = undefined
      revision = undefined
    },
    preserve(destination: ArrayBuffer) {
      if (previous?.buffer === destination) {
        previous = previous.slice()
      }
    },
  }
}
