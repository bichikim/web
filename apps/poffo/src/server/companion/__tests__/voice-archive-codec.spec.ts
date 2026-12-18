/** @vitest-environment node */
import {Buffer} from 'node:buffer'
import {gzipSync} from 'node:zlib'
import {expect, test} from 'vitest'
import type {NarrationFrame} from '../../../companion/reply-stream'
import {decodeOpusArchive, encodeOpusArchive} from '../opus-voice-archive'
import {compressVoiceArchive, expandVoiceArchive} from '../voice-archive-codec'

const frames = [
  {
    // Minimum and maximum int16 values, a wraparound, and an odd trailing byte.
    pcm: Buffer.from([0x00, 0x80, 0xff, 0x7f, 0x00, 0x00, 0xa5]).toString('base64'),
    segment: 0,
    sequence: 0,
    type: 'voice',
  },
  {
    timing: {
      offset: 0,
      segment: 0,
      sequence: 0,
      words: [{end: 0.8, start: 0.1, text: '안녕하세요'}],
    },
    type: 'voice-timing',
  },
  {pcm: Buffer.from([0xff, 0xff, 0]).toString('base64'), segment: 1, type: 'voice'},
] as const satisfies readonly NarrationFrame[]
const original = frames.map((frame) => `${JSON.stringify(frame)}\n`).join('')

test('restores every byte of PCM and the original timing frames', async () => {
  expect(await expandVoiceArchive(await compressVoiceArchive(frames))).toBe(original)
})

test('reads archive rows made before the new compression format', async () => {
  expect(await expandVoiceArchive(gzipSync(original))).toBe(original)
})

test('stores a standard Opus file and restores playback lengths and timing', async () => {
  const pcm = Buffer.alloc(24_000)
  for (let offset = 0; offset < pcm.length; offset += 2) {
    pcm.writeInt16LE(Math.round(Math.sin(offset / 17) * 8_000), offset)
  }
  const input = [
    {...frames[0]!, pcm: pcm.subarray(0, 9_000).toString('base64')},
    frames[1]!,
    {...frames[2]!, pcm: pcm.subarray(9_000).toString('base64')},
  ] satisfies NarrationFrame[]
  const {audio, timeline} = await encodeOpusArchive(input)
  expect(audio.toString('ascii', 0, 4)).toBe('OggS')
  expect(audio.includes('OpusHead')).toBe(true)
  expect(audio.length).toBeLessThan(pcm.length / 4)
  const restored = (await decodeOpusArchive(audio, timeline))
    .trim()
    .split('\n')
    .map((frame) => JSON.parse(frame))
  expect(restored[1]).toEqual(input[1])
  expect(restored[0]).toMatchObject({segment: 0, sequence: 0, type: 'voice'})
  expect(restored[2]).toMatchObject({segment: 1, type: 'voice'})
  expect(Buffer.from(restored[0].pcm, 'base64')).toHaveLength(9_000)
  expect(Buffer.from(restored[2].pcm, 'base64')).toHaveLength(15_000)
})
