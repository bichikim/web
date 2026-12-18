import {readWavHeader} from '../audio/decode-wav'
import type {PuppetMotion} from '../document'
import type {PoffoSoundLimits} from '../poffo-file/types'
import {decodeDataUrl} from './decode-data-url'

const BASE64_BYTES = 3
const BASE64_CHARACTERS = 4

export const soundsFit = (motions: readonly PuppetMotion[], limits: PoffoSoundLimits): boolean => {
  const sources = new Set(motions.flatMap((motion) => motion.sound?.src ?? []))
  let remaining = limits.totalBytes
  for (const source of sources) {
    if (!source.startsWith('data:')) {
      return false
    }
    const delimiter = source.indexOf(',')
    const limit = Math.min(limits.assetBytes, remaining)
    const encodedLimit = Math.ceil(limit / BASE64_BYTES) * BASE64_CHARACTERS
    if (delimiter < 0 || source.length - delimiter - 1 > encodedLimit) {
      return false
    }
    const asset = decodeDataUrl(source)
    if (asset === undefined || asset.bytes.length > limit || !readWavHeader(asset.bytes).ok) {
      return false
    }
    remaining -= asset.bytes.length
  }
  return true
}
