import type {PuppetDocument} from '../document'
import type {PoffoMaskLimits} from '../poffo-file/types'
import {partMaskOrder} from './part-mask-order'

function* groupMaskIds(scene: PuppetDocument['scene']): Generator<ReadonlyArray<string>> {
  const pending = [...(scene?.roots ?? [])]
  for (const node of pending) {
    if (node.kind !== 'part') {
      for (const child of node.children) {
        pending.push(child)
      }
      if (node.kind === 'group' && node.properties?.offscreen === true) {
        yield node.properties.clippingMaskIds ?? []
      }
    }
  }
}

/** Counts the renderer's expanded plans without constructing a tree for each mask path. */
export const masksFit = (document: PuppetDocument, limits: PoffoMaskLimits): boolean => {
  const ordered = partMaskOrder(document.parts)
  if (ordered === undefined) {
    return false
  }
  const costs = new Map<string, {readonly depth: number; readonly sources: number}>()
  let remaining = limits.sources
  const measure = (ids: ReadonlyArray<string>) => {
    let depth = 0
    let sources = 0
    for (const id of ids) {
      const child = costs.get(id)!
      depth = Math.max(depth, child.depth + 1)
      sources += child.sources + 1
      if (depth > limits.depth || sources > remaining) {
        return undefined
      }
    }
    remaining -= sources
    return {depth, sources}
  }
  for (const part of ordered) {
    const cost = measure(part.properties?.clippingMaskIds ?? [])
    if (cost === undefined) {
      return false
    }
    costs.set(part.id, cost)
  }
  for (const ids of groupMaskIds(document.scene)) {
    if (measure(ids) === undefined) {
      return false
    }
  }
  return (
    remaining === limits.sources ||
    limits.viewportEdge === undefined ||
    Math.max(document.viewport.width, document.viewport.height) <= limits.viewportEdge
  )
}
