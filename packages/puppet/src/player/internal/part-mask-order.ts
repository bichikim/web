import type {PuppetPart} from '../document'

/** Dependencies first, or undefined for a missing mask part or a cycle. */
export const partMaskOrder = (
  parts: ReadonlyArray<PuppetPart>,
): ReadonlyArray<PuppetPart> | undefined => {
  const partIds = new Set(parts.map(({id}) => id))
  const parents = new Map<string, PuppetPart[]>()
  const remaining = new Map<string, number>()
  const ordered: PuppetPart[] = []
  for (const part of parts) {
    const masks = part.properties?.clippingMaskIds ?? []
    if (masks.length === 0) {
      ordered.push(part)
    }
    remaining.set(part.id, masks.length)
    for (const mask of masks) {
      if (!partIds.has(mask)) {
        return undefined
      }
      const consumers = parents.get(mask) ?? []
      consumers.push(part)
      parents.set(mask, consumers)
    }
  }
  for (const {id} of ordered) {
    for (const parent of parents.get(id) ?? []) {
      const count = remaining.get(parent.id)! - 1
      remaining.set(parent.id, count)
      if (count === 0) {
        ordered.push(parent)
      }
    }
  }
  return ordered.length === parts.length ? ordered : undefined
}
