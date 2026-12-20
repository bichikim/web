/** @vitest-environment node */
import {expect, it} from 'vitest'
import {decodePcmWav} from '../audio'
import {encodeMonoPcm16Wav} from '../../../utils/encode-mono-pcm16-wav'

it('should reject WAV files that decode to zero PCM frames', () => {
  const buffer = encodeMonoPcm16Wav(new Float32Array([1]), 8000)
  const view = new DataView(buffer)
  view.setUint16(22, 2, true)
  view.setUint32(40, 2, true)

  expect(() => decodePcmWav(new Uint8Array(buffer))).toThrow(
    expect.objectContaining({code: 'invalid-audio'}),
  )
})
