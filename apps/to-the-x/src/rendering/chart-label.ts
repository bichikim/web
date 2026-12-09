import {Container, Graphics, Rectangle, Text} from 'pixi.js'
import {themeColor, themeColorNumber} from '../theme/theme'

const PADDING = 3
const DEFAULT_SIZE = 12
const SYSTEM_LABEL_SIZE = 10
const CENTER = 0.5
const MARKER_GAP = 4
const MARKER_STROKE = 1.25
const SETTLEMENT_DOT_RATIO = 0.8
const HUB_RADIUS_RATIO = 0.54
const SHIP_RING_WIDTH_RATIO = 0.43
const SHIP_RING_HEIGHT_RATIO = 0.78
const SYSTEM_LABEL_COLORS = {
  neutral: {idle: 'muted', selected: 'paper'},
  owned: {idle: 'signal', selected: 'amber'},
} as const
type ChartLabelMarker = 'filled' | 'hollow' | 'mothership' | 'station'
export interface ChartLabelOptions {
  /** Displayed text color, defaulting to the chart's primary text. */
  readonly color?: number
  /** Font size in CSS pixels, defaulting to twelve. */
  readonly size?: number
  /** Horizontal alignment at the label position, defaulting to left. */
  readonly align?: 'left' | 'center' | 'right'
  readonly marker?: ChartLabelMarker
}
export const systemLabelStyle = (selected: boolean, ownership: 'neutral' | 'owned' = 'neutral') => {
  return {
    color: themeColorNumber(SYSTEM_LABEL_COLORS[ownership][selected ? 'selected' : 'idle']),
    size: selected ? DEFAULT_SIZE : SYSTEM_LABEL_SIZE,
  }
}
const drawMarker = (marker: ChartLabelMarker, radius: number, color: string | number): Graphics => {
  const graphic = new Graphics({label: 'chart-label-marker'})
  const edge = radius - MARKER_STROKE * CENTER
  const stroke = {cap: 'round' as const, color, width: MARKER_STROKE}
  switch (marker) {
    case 'filled':
      return graphic.circle(0, 0, radius).fill(color)
    case 'hollow':
      return graphic.circle(0, 0, edge).stroke(stroke)
    case 'station': {
      const hub = edge * HUB_RADIUS_RATIO
      return graphic
        .circle(0, 0, hub)
        .moveTo(-edge, 0)
        .lineTo(-hub, 0)
        .moveTo(hub, 0)
        .lineTo(edge, 0)
        .moveTo(0, -edge)
        .lineTo(0, -hub)
        .moveTo(0, hub)
        .lineTo(0, edge)
        .stroke(stroke)
    }
    case 'mothership': {
      const ringWidth = edge * SHIP_RING_WIDTH_RATIO
      const ringHeight = edge * SHIP_RING_HEIGHT_RATIO
      const rear = -edge + ringWidth
      const front = edge - ringWidth
      return graphic
        .ellipse(rear, 0, ringWidth, ringHeight)
        .moveTo(rear, -ringHeight)
        .lineTo(front, -ringHeight)
        .quadraticCurveTo(edge, -ringHeight, edge, 0)
        .quadraticCurveTo(edge, ringHeight, front, ringHeight)
        .lineTo(rear, ringHeight)
        .stroke(stroke)
    }
  }
}
/** A screen-sized text label with an opaque chart-background plate. */
export const createChartLabel = (text: string, options: ChartLabelOptions = {}): Container => {
  const scene = new Container({label: 'chart-label'})
  const size = options.size ?? DEFAULT_SIZE
  const item = new Text({
    style: {
      fill: options.color ?? themeColor('paper'),
      fontFamily: 'sans-serif',
      fontSize: size,
      letterSpacing: size < DEFAULT_SIZE ? 1 : 0,
    },
    text,
  })
  const anchor = options.align === 'center' ? CENTER : options.align === 'right' ? 1 : 0
  const {marker} = options
  const settlementDot = marker === 'filled' || marker === 'hollow'
  const diameter = settlementDot ? size * SETTLEMENT_DOT_RATIO : size
  const markerWidth = marker === undefined ? 0 : diameter + MARKER_GAP
  const width = item.width + markerWidth
  const {height} = item
  const left = -width * anchor
  item.anchor.x = anchor
  item.x = markerWidth * (1 - anchor)
  const bounds = new Rectangle(left - PADDING, -PADDING, width + PADDING * 2, height + PADDING * 2)
  const plate = new Graphics()
    .rect(bounds.x, bounds.y, bounds.width, bounds.height)
    .fill(themeColor('ink'))
  scene.addChild(plate, item)
  if (marker !== undefined) {
    const color = options.color ?? themeColor('signal')
    const radius = diameter * CENTER
    const icon = drawMarker(marker, radius, color)
    icon.position.set(left + radius, height * CENTER)
    scene.addChild(icon)
  }
  scene.hitArea = bounds
  scene.interactiveChildren = false
  scene.eventMode = 'none'
  return scene
}
