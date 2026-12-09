export interface ChartSelectionOptions {
  readonly canSelect: () => boolean
  readonly onSelect: (id: string) => void
  readonly onOpen?: (id: string) => void
  readonly onPointerDown: (event: PointerEvent & {currentTarget: HTMLDivElement}) => void
}
export const createChartSelection = (options: ChartSelectionOptions) => {
  let tapped: string | null = null
  return {
    onOpen: () => {
      if (tapped !== null && options.canSelect()) {
        options.onOpen?.(tapped)
      }
    },
    onPointerDown: (event: PointerEvent & {currentTarget: HTMLDivElement}) => {
      tapped = null
      options.onPointerDown(event)
    },
    onSelect: (id: string) => {
      if (options.canSelect()) {
        tapped = id
        options.onSelect(id)
      }
    },
  }
}
