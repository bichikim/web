import {Buffer} from 'node:buffer'
import {promisify} from 'node:util'
import {brotliCompress, brotliDecompress, constants, gunzip} from 'node:zlib'
import {decode, encode} from '@msgpack/msgpack'
import type {NarrationFrame} from '../../companion/reply-stream.js'

const MAXIMUM_FRAME_BYTES = 6_000_000
const PACKED_PCM = 0x50
const BROTLI_QUALITY = 5
const SAMPLE_BYTES = 2
const BYTE_RANGE = 256
const SAMPLE_RANGE = BYTE_RANGE * BYTE_RANGE
const HALF_SAMPLE_RANGE = SAMPLE_RANGE / 2
const compress = promisify(brotliCompress)
const expand = promisify(brotliDecompress)
const expandLegacy = promisify(gunzip)
const limits = {maxOutputLength: MAXIMUM_FRAME_BYTES}

type TimedVoiceFrame = Extract<NarrationFrame, {type: 'voice'}>
type PackedNarrationFrame =
  | Exclude<NarrationFrame, TimedVoiceFrame>
  | (Omit<TimedVoiceFrame, 'pcm'> & {pcm: Uint8Array})

const serialize = (frames: readonly NarrationFrame[]) =>
  frames.map((frame) => `${JSON.stringify(frame)}\n`).join('')

// Store adjacent PCM16 differences in separate high and low byte runs. Both transforms
// are reversible, including signed wraparound and a possible trailing transport byte.
const packPcm = (pcm: Buffer) => {
  const packed = Buffer.from(pcm)
  const count = Math.floor(pcm.length / SAMPLE_BYTES)
  let previous = 0
  for (let index = 0; index < count; index += 1) {
    const sample = pcm.readInt16LE(index * SAMPLE_BYTES)
    const delta =
      ((sample - previous + HALF_SAMPLE_RANGE + SAMPLE_RANGE) % SAMPLE_RANGE) - HALF_SAMPLE_RANGE
    const folded = delta < 0 ? -(2 * delta) - 1 : 2 * delta
    packed[index] = Math.floor(folded / BYTE_RANGE)
    packed[count + index] = folded % BYTE_RANGE
    previous = sample
  }
  return packed
}

const unpackPcm = (packed: Uint8Array) => {
  const pcm = Buffer.from(packed)
  const count = Math.floor(packed.length / SAMPLE_BYTES)
  let sample = 0
  for (let index = 0; index < count; index += 1) {
    const folded = packed[index]! * BYTE_RANGE + packed[count + index]!
    const magnitude = Math.floor(folded / 2)
    const delta = folded % 2 === 0 ? magnitude : -magnitude - 1
    sample = (sample + delta + SAMPLE_RANGE) % SAMPLE_RANGE
    pcm.writeUInt16LE(sample, index * SAMPLE_BYTES)
  }
  return pcm.toString('base64')
}

export const compressVoiceArchive = async (frames: readonly NarrationFrame[]) => {
  if (Buffer.byteLength(serialize(frames)) > MAXIMUM_FRAME_BYTES) {
    throw new Error('Companion conversation audio exceeded the archive limit')
  }
  const packed = frames.map(
    (frame): PackedNarrationFrame =>
      frame.type === 'voice' ? {...frame, pcm: packPcm(Buffer.from(frame.pcm, 'base64'))} : frame,
  )
  const compressed = await compress(encode(packed, {ignoreUndefined: true}), {
    params: {[constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY},
  })
  return Buffer.concat([Buffer.of(PACKED_PCM), compressed])
}

export const expandVoiceArchive = async (encoded: Buffer) => {
  if (encoded[0] !== PACKED_PCM) {
    return (await expandLegacy(encoded, limits)).toString('utf8')
  }
  const packed = decode(await expand(encoded.subarray(1), limits)) as PackedNarrationFrame[]
  return serialize(
    packed.map((frame) => (frame.type === 'voice' ? {...frame, pcm: unpackPcm(frame.pcm)} : frame)),
  )
}
