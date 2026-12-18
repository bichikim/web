import {Buffer} from 'node:buffer'
import createOpusEncoder from '@audio/encode-opus'
import {OggOpusDecoder} from 'ogg-opus-decoder'
import {z} from 'zod'
import type {NarrationFrame} from '../../companion/reply-stream.js'

const SAMPLE_RATE = 24_000
const VOICE_BITRATE_KBPS = 32
const PCM_SAMPLE_SCALE = 32_768
const PCM_SAMPLE_BYTES = 2
const MAXIMUM_PCM_BYTES = 6_000_000
const OPUS_PACKET_SAMPLES = 480

const timeline = z.array(
  z.discriminatedUnion('type', [
    z.object({
      bytes: z.number().int().nonnegative(),
      segment: z.number().int().nonnegative(),
      sequence: z.number().int().nonnegative().optional(),
      type: z.literal('voice'),
    }),
    z.object({
      timing: z.object({
        offset: z.number().nonnegative(),
        segment: z.number().int().nonnegative(),
        sequence: z.number().int().nonnegative(),
        source: z.string().optional(),
        words: z.array(z.object({end: z.number(), start: z.number(), text: z.string()})),
      }),
      type: z.literal('voice-timing'),
    }),
  ]),
)

const clipByteLength = (bytes: number) => {
  if (bytes === 0 || bytes > MAXIMUM_PCM_BYTES || bytes % PCM_SAMPLE_BYTES !== 0) {
    throw new Error('Invalid PCM length for Opus archive')
  }
  return bytes / PCM_SAMPLE_BYTES
}

export const encodeOpusArchive = async (frames: readonly NarrationFrame[]) => {
  const pcmChunks: Buffer[] = []
  const info = frames.map((frame) => {
    if (frame.type === 'voice-timing') {
      return frame
    }
    const {pcm, ...descriptor} = frame
    const audio = Buffer.from(pcm, 'base64')
    pcmChunks.push(audio)
    return {...descriptor, bytes: audio.length}
  })
  const pcm = Buffer.concat(pcmChunks)
  const samples = new Float32Array(clipByteLength(pcm.length))
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = pcm.readInt16LE(index * PCM_SAMPLE_BYTES) / PCM_SAMPLE_SCALE
  }
  const encoder = await createOpusEncoder({
    bitrate: VOICE_BITRATE_KBPS,
    channels: 1,
    sampleRate: SAMPLE_RATE,
  })
  try {
    return {audio: Buffer.concat([encoder.encode([samples]), encoder.flush()]), timeline: info}
  } finally {
    encoder.free()
  }
}

export const decodeOpusArchive = async (audio: Uint8Array, metadata: unknown) => {
  const info = timeline.parse(metadata)
  const bytes = info.reduce((size, frame) => size + (frame.type === 'voice' ? frame.bytes : 0), 0)
  const sampleCount = clipByteLength(bytes)
  // The decoder supports sampleRate, which is missing from its published constructor type.
  const options = {forceStereo: false, sampleRate: SAMPLE_RATE}
  const decoder = new OggOpusDecoder(options)
  await decoder.ready
  try {
    const {channelData, errors, sampleRate, samplesDecoded} = await decoder.decodeFile(audio)
    const [channel] = channelData
    if (
      errors.length > 0 ||
      channelData.length !== 1 ||
      Number(sampleRate) !== SAMPLE_RATE ||
      channel?.length !== samplesDecoded ||
      samplesDecoded < sampleCount ||
      samplesDecoded - sampleCount >= OPUS_PACKET_SAMPLES
    ) {
      throw new Error('Stored Opus audio does not match its timeline')
    }
    const pcm = Buffer.allocUnsafe(bytes)
    // Some short clips decode with the last packet's padding still attached.
    for (let index = 0; index < sampleCount; index += 1) {
      const sample = Math.round(channel[index]! * PCM_SAMPLE_SCALE)
      pcm.writeInt16LE(
        Math.max(-PCM_SAMPLE_SCALE, Math.min(PCM_SAMPLE_SCALE - 1, sample)),
        index * PCM_SAMPLE_BYTES,
      )
    }
    let offset = 0
    return info
      .map((frame) => {
        if (frame.type === 'voice-timing') {
          return `${JSON.stringify(frame)}\n`
        }
        const {bytes: length, ...descriptor} = frame
        const pcmFrame = pcm.toString('base64', offset, offset + length)
        offset += length
        return `${JSON.stringify({...descriptor, pcm: pcmFrame})}\n`
      })
      .join('')
  } finally {
    decoder.free()
  }
}
