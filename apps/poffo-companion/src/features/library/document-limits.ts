import type {PoffoDecodeLimits} from '@winter-love/puppet/player'

export const COMPANION_DOCUMENT_LIMITS = {
  sectionBytes: 50_331_648,
  texture: {edge: 4096, pixels: 58_720_256},
  totalBytes: 67_108_864,
} satisfies PoffoDecodeLimits
