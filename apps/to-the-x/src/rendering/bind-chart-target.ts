import type {Container} from 'pixi.js'
const HOVER_ALPHA = 0.7
export interface ChartTargetHandlers {
  /** Selects the pointed chart object. */
  readonly onSelect: (id: string) => void
  /** Inspects the pointed object; omitted disables external hover feedback. */
  readonly onHover?: (id: string | null) => void
}
/** Gives glyphs and nameplates the same target without bubbling to underlying map picking. */
export const bindChartTarget = (
  graphic: Container,
  id: string,
  handlers: ChartTargetHandlers,
  hoverAlpha = HOVER_ALPHA,
): void => {
  graphic.eventMode = 'static'
  graphic.cursor = 'pointer'
  graphic.on('pointertap', (event) => {
    event.stopPropagation()
    handlers.onSelect(id)
  })
  graphic.on('pointerover', () => {
    graphic.alpha = hoverAlpha
    handlers.onHover?.(id)
  })
  graphic.on('pointermove', (event) => {
    event.stopPropagation()
    handlers.onHover?.(id)
  })
  graphic.on('pointerout', () => {
    graphic.alpha = 1
    handlers.onHover?.(null)
  })
}
