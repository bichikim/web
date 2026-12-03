import {type Container, Graphics} from 'pixi.js'
import {bindChartTarget, type ChartTargetHandlers} from './bind-chart-target'
import {createChartLabel, systemLabelStyle} from './chart-label'
import {ChartSelectionOutline} from './chart-selection-outline'
import {createScoutHull} from './scout-hull'
import {themeColor, themeColorNumber} from '../theme/theme'
import type {Craft} from '../game/types'
import type {SurfacePoint} from './surface-light'

/* eslint-disable no-magic-numbers -- Chart dimensions and color values define the marker artwork. */
const MUTED_HULL = 0x89aaa9

interface CraftLayers {
  /** World-space ship shapes and selection outlines. */
  readonly bodies: Container
  /** Screen-sized labels rendered over the ships. */
  readonly labels: Container
}
interface CraftMarkerOptions extends ChartTargetHandlers {
  /** Selected chart object identifier. */
  readonly selection: string
}

/** Paints the deployed hull and places its clickable caption over the chart. */
export const drawDeployedCraft = (
  {bodies, labels}: CraftLayers,
  options: CraftMarkerOptions,
  craft: Craft,
  {x, y}: SurfacePoint,
): void => {
  const signal = themeColorNumber('signal')
  const scout = craft.role === 'scout'
  const abandoned = craft.status === 'abandoned'
  const selected = options.selection === craft.id
  const graphic = scout
    ? createScoutHull()
    : new Graphics()
        .circle(0, 0, 12)
        .fill({alpha: 0.01, color: themeColor('ink')})
        .poly([0, -8, 5, 6, 0, 3, -5, 6])
        .fill(abandoned ? MUTED_HULL : signal)
  if (scout && abandoned) {
    graphic.tint = MUTED_HULL
  }
  graphic.label = `craft:${craft.id}`
  graphic.position.set(x, y)
  bodies.addChild(graphic)
  const bounds = graphic.getLocalBounds()
  if (selected) {
    const border = new ChartSelectionOutline(abandoned ? 'fixed' : 'mobile', (outline, offset) =>
      scout
        ? outline.roundRect(
            bounds.x - offset,
            bounds.y - offset,
            bounds.width + 2 * offset,
            bounds.height + 2 * offset,
            offset,
          )
        : outline.circle(0, 0, 8 + offset),
    )
    border.position.copyFrom(graphic.position)
    border.scale.copyFrom(graphic.scale)
    bodies.addChild(border)
  }
  const nameplate = createChartLabel(craft.name, {
    ...systemLabelStyle(selected, abandoned ? 'neutral' : 'owned'),
    align: scout ? 'center' : 'left',
  })
  nameplate.position.set(scout ? x : x + 16, scout ? y + bounds.maxY * graphic.scale.y : y - 7)
  nameplate.pivot.y = scout ? -8 : 0
  labels.addChild(nameplate)
  bindChartTarget(graphic, craft.id, options, 1)
  bindChartTarget(nameplate, craft.id, options, 1)
}
