const PERCENT = 100
const COMPACT_THRESHOLD = 10
const compact = new Intl.NumberFormat('ko-KR', {maximumFractionDigits: 1, notation: 'compact'})
const zoomLabel = (scale: number) =>
  scale >= COMPACT_THRESHOLD ? `${compact.format(scale)}×` : `${Math.round(scale * PERCENT)}%`
export interface SChartZoomProps {
  readonly scale?: number
  readonly onIncrease?: () => void
  readonly onDecrease?: () => void
  readonly onReset?: () => void
}
export const SChartZoom = (props: SChartZoomProps) => (
  <div class="absolute right-2 top-2 flex gap-1 bg-ink" role="group" aria-label="지도 배율">
    <button
      class="s-button min-h-8 px-2 py-1 text-xs"
      aria-label="지도 축소"
      disabled={props.onDecrease === undefined}
      onClick={() => props.onDecrease?.()}
    >
      −
    </button>
    <button
      class="s-button min-h-8 min-w-14 px-2 py-1 text-xs"
      aria-label="지도 배율 초기화"
      disabled={props.onReset === undefined}
      onClick={() => props.onReset?.()}
    >
      {zoomLabel(props.scale ?? 1)}
    </button>
    <button
      class="s-button min-h-8 px-2 py-1 text-xs"
      aria-label="지도 확대"
      disabled={props.onIncrease === undefined}
      onClick={() => props.onIncrease?.()}
    >
      +
    </button>
  </div>
)
