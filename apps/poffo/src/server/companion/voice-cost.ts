import {Buffer} from 'node:buffer'
import {PO_PER_USD, SUBUNITS_PER_PO} from '../../companion/usage-settings.js'
import type {FishVoiceModel} from '../../companion/voice-settings.js'

// S3 Pro is priced at $15 per million bytes of UTF-8 input.
const S3_PRO_USD_PER_MILLION_BYTES = 15
const BYTES_PER_PRICE_UNIT = 1_000_000
const PAID_VOICE_SUBUNITS_PER_BYTE =
  (S3_PRO_USD_PER_MILLION_BYTES * PO_PER_USD * SUBUNITS_PER_PO) / BYTES_PER_PRICE_UNIT

export const voiceCost = (model: FishVoiceModel, text: string) =>
  model === 's3-pro' ? Buffer.byteLength(text, 'utf8') * PAID_VOICE_SUBUNITS_PER_BYTE : 0
