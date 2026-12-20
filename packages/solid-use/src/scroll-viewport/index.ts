/** Measures changes to the viewport or its overflowing content. */
export const observeScrollViewport = (viewport: HTMLElement, measure: () => void) => {
  const resize =
    typeof globalThis.ResizeObserver === 'undefined'
      ? undefined
      : new globalThis.ResizeObserver(measure)
  const observed = new Set<Element>()
  const observeContent = () => {
    if (resize === undefined) {
      return
    }
    const targets = new Set<Element>([viewport, ...viewport.children])
    for (const target of observed) {
      if (!targets.has(target)) {
        resize.unobserve(target)
        observed.delete(target)
      }
    }
    for (const target of targets) {
      if (!observed.has(target)) {
        resize.observe(target)
        observed.add(target)
      }
    }
  }
  observeContent()
  const mutations =
    typeof globalThis.MutationObserver === 'undefined'
      ? undefined
      : new globalThis.MutationObserver(() => {
          observeContent()
          measure()
        })
  mutations?.observe(viewport, {
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  })
  return () => {
    resize?.disconnect()
    mutations?.disconnect()
  }
}
