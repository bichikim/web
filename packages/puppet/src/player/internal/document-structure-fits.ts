import type {PoffoComplexityLimits} from '../poffo-file/types'
import {isRecord} from './parse-primitives'

const dataUrlUnits = (value: unknown): number =>
  typeof value === 'string' && /^data:/iu.test(value) ? value.length : 0

const embeddedTextureUnits = (document: Readonly<Record<string, unknown>>): number => {
  const {parts, textureAssets} = document
  const references = new Set<string>()
  let units = 0
  if (Array.isArray(parts)) {
    for (const part of parts as readonly unknown[]) {
      if (isRecord(part) && isRecord(part.texture)) {
        units += dataUrlUnits(part.texture.src)
        if (typeof part.texture.assetId === 'string') {
          references.add(part.texture.assetId)
        }
      }
    }
  }
  if (isRecord(textureAssets)) {
    for (const reference of references) {
      if (Object.hasOwn(textureAssets, reference)) {
        units += dataUrlUnits(textureAssets[reference])
      }
    }
  }
  return units
}

const embeddedSoundUnits = (motions: unknown): number =>
  Array.isArray(motions)
    ? (motions as readonly unknown[]).reduce<number>(
        (units, motion) =>
          isRecord(motion) && isRecord(motion.sound)
            ? units + dataUrlUnits(motion.sound.src)
            : units,
        0,
      )
    : 0

export const documentStructureFits = (
  document: Readonly<Record<string, unknown>>,
  limits: NonNullable<PoffoComplexityLimits['structure']>,
): boolean => {
  let containersRemaining = limits.containers
  let entriesRemaining = limits.entries
  // The Blob parser applies the texture and WAV limits to the referenced sources.
  let textRemaining =
    limits.textUnits === undefined
      ? Infinity
      : limits.textUnits + embeddedTextureUnits(document) + embeddedSoundUnits(document.motions)

  const fits = (value: unknown, depthRemaining: number): boolean => {
    if (typeof value === 'string') {
      textRemaining -= value.length
      return textRemaining >= 0
    }
    if (!isRecord(value)) {
      return true
    }
    containersRemaining -= 1
    if (containersRemaining < 0 || depthRemaining <= 0) {
      return false
    }
    const childDepth = depthRemaining - 1
    if (Array.isArray(value)) {
      entriesRemaining -= value.length
      return entriesRemaining >= 0 && value.every((entry: unknown) => fits(entry, childDepth))
    }
    for (const key in value) {
      if (Object.hasOwn(value, key)) {
        entriesRemaining -= 1
        textRemaining -= key.length
        if (entriesRemaining < 0 || textRemaining < 0 || !fits(value[key], childDepth)) {
          return false
        }
      }
    }
    return true
  }

  return fits(document, limits.depth)
}
