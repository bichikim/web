import type {useChartCamera} from '../use-chart-camera'
const WHEEL_SPEED = 0.002
const WHEEL_LINE = 16
export interface ChartInputOptions {
  readonly camera: ReturnType<typeof useChartCamera>
  readonly enabled: () => boolean
  readonly unitsPerPixel?: () => number
}
type ChartPointer = PointerEvent & {currentTarget: HTMLDivElement}
type ChartWheel = WheelEvent & {currentTarget: HTMLDivElement}
const pointFromEvent = (event: MouseEvent & {currentTarget: HTMLDivElement}) => {
  const bounds = event.currentTarget.getBoundingClientRect()
  return {
    x: event.clientX - bounds.left - bounds.width / 2,
    y: event.clientY - bounds.top - bounds.height / 2,
  }
}
export const createChartInput = (options: ChartInputOptions) => {
  const unitsPerPixel = () => options.unitsPerPixel?.() ?? 1
  const point = (event: ChartPointer | ChartWheel, units = unitsPerPixel()) => {
    const position = pointFromEvent(event)
    return {x: position.x * units, y: position.y * units}
  }
  const handleWheel = (event: ChartWheel) => {
    if (!options.enabled()) {
      return
    }
    event.preventDefault()
    const unit =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? WHEEL_LINE
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? event.currentTarget.clientHeight
          : 1
    options.camera.zoomInput(Math.exp(-event.deltaY * unit * WHEEL_SPEED), point(event))
  }
  const handlePointerDown = (event: ChartPointer) => {
    if (
      event.button === 0 &&
      options.camera.begin(event.pointerId, point(event)) &&
      options.camera.pinching()
    ) {
      event.currentTarget.setPointerCapture(event.pointerId)
    }
  }
  const handlePointerMove = (event: ChartPointer) => {
    const units = unitsPerPixel()
    if (
      options.camera.move(event.pointerId, point(event, units), units) &&
      !event.currentTarget.hasPointerCapture(event.pointerId)
    ) {
      event.currentTarget.setPointerCapture(event.pointerId)
    }
  }
  const handlePointerEnd = (event: ChartPointer) => {
    options.camera.end(event.pointerId)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }
  const handleCaptureLost = (event: ChartPointer) => {
    if (event.target === event.currentTarget) {
      options.camera.end(event.pointerId)
    }
  }
  return {
    onLostPointerCapture: handleCaptureLost,
    onPointerCancel: handlePointerEnd,
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerEnd,
    onWheel: handleWheel,
  }
}
