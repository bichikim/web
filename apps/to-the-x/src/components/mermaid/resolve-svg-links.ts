import {resolveEncyclopediaLink} from '../encyclopedia-link'

export interface ResolveSvgLinksOptions {
  readonly source: string
  readonly svg: string
}
const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink'
/** Resolves Mermaid's native SVG links through the encyclopedia's document policy. */
export const resolveSvgLinks = (options: ResolveSvgLinksOptions): SVGSVGElement | null => {
  const document = new DOMParser().parseFromString(options.svg, 'text/html')
  const svg = document.querySelector('svg')
  if (svg === null) {
    return null
  }
  for (const link of svg.querySelectorAll('a')) {
    const url = link.getAttribute('href') ?? link.getAttributeNS(XLINK_NAMESPACE, 'href') ?? ''
    const href = resolveEncyclopediaLink({source: options.source, url})
    if (href === null) {
      link.replaceWith(...link.childNodes)
    } else {
      link.removeAttributeNS(XLINK_NAMESPACE, 'href')
      link.setAttribute('href', href)
      link.setAttribute('tabindex', '0')
      link.setAttribute('aria-label', link.textContent?.trim() ?? '')
    }
  }
  return svg
}
