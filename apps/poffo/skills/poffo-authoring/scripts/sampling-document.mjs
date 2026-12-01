/** Limits CPU reference work to sampled parts and ancestors; cross-branch skinning keeps its scene. */
export const samplingDocument = (document, partIds) => {
  const selected = new Set(partIds)
  let hasSkinning = false
  const prune = (nodes) =>
    nodes.flatMap((node) => {
      if (node.kind === 'part') {
        hasSkinning ||= node.skinning !== undefined
        return selected.has(node.id) ? [node] : []
      }
      const children = prune(node.children)
      return children.length ? [{...node, children}] : []
    })
  const roots = document.scene === undefined ? undefined : prune(document.scene.roots)
  return {
    ...document,
    parts: document.parts.filter((part) => selected.has(part.id)),
    ...(roots === undefined || hasSkinning ? {} : {scene: {...document.scene, roots}}),
  }
}
