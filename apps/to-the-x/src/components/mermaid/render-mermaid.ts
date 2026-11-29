import type {Mermaid} from 'mermaid'
import {resolveSvgLinks} from './resolve-svg-links'

export interface RenderMermaidOptions {
  readonly definition: string
  readonly id: string
  readonly source: string
}
let renderer: Promise<Mermaid> | null = null
const loadMermaid = (): Promise<Mermaid> => {
  renderer ??= import('mermaid')
    .then(({default: mermaid}) => {
      mermaid.initialize({
        htmlLabels: false,
        layout: 'dagre',
        securityLevel: 'strict',
        startOnLoad: false,
        suppressErrorRendering: true,
      })
      return mermaid
    })
    .catch((error: unknown) => {
      renderer = null
      throw error
    })
  return renderer
}
/** Mermaid queues concurrent renders. A failed diagram returns null so the caller shows its source. */
export const renderMermaid = async (
  options: RenderMermaidOptions,
): Promise<SVGSVGElement | null> => {
  try {
    const mermaid = await loadMermaid()
    const {svg} = await mermaid.render(options.id, options.definition)
    return resolveSvgLinks({source: options.source, svg})
  } catch (error) {
    console.warn('백과사전 그래프 렌더링 실패', error)
    return null
  }
}
