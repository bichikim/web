import {bindChartTarget} from './bind-chart-target'
import {themeColor, themeColorNumber} from '../theme/theme'
import {type Container, Graphics} from 'pixi.js'
import {stellarLayout} from './stellar-layout'
import {createChartLabel, systemLabelStyle} from './chart-label'
import {ChartSelectionOutline} from './chart-selection-outline'
import type {ChartOptions} from './chart'
import type {StellarBody} from '../game/types'
const STAR_COLORS: Readonly<Record<StellarBody['spectral'], number>> = {
  A: 0xc5d9f1,
  B: 0x9cb9ef,
  F: 0xd6e4ed,
  G: 0xe8dfb0,
  K: 0xe5b879,
  M: 0xd58c67,
  O: 0x83a4ed,
}
/* eslint-disable no-magic-numbers -- Schematic stellar glyphs and label placement in canvas units. */
interface StellarLayers {
  /** Opaque stellar bodies and selection targets. */
  readonly bodies: Container
  /** Fixed-size captions above every orbit and body. */
  readonly labels: Container
}
export const drawSystemStars = (layers: StellarLayers, options: ChartOptions, system: string) => {
  for (const [index, {body, x, y, radius, orbit}] of stellarLayout(
    options.state,
    system,
  ).entries()) {
    const dark = body.kind === 'black-hole'
    const selected = options.selection === body.id
    const color = dark ? themeColorNumber('paper') : STAR_COLORS[body.spectral]
    const graphic = new Graphics({label: body.id})
      .circle(x, y, radius)
      .fill(dark ? themeColor('ink') : color)
      .stroke({color, width: dark ? 2 : 0})
    bindChartTarget(graphic, body.id, options, 1)
    layers.bodies.addChild(graphic)
    if (selected) {
      const edge = radius + (dark ? 1 : 0)
      layers.bodies.addChild(
        new ChartSelectionOutline('fixed', (outline, offset) =>
          outline.circle(x, y, edge + offset),
        ),
      )
    }
    const text = dark ? `${body.name} · 블랙홀` : `${body.name} · ${body.spectral}형`
    const style = systemLabelStyle(selected)
    const caption = createChartLabel(text, {
      ...style,
      align: 'center',
      color: selected ? style.color : color,
    })
    const above = index === 0 && orbit !== undefined
    caption.position.set(x, y + (above ? -1 : 1) * (radius + 8))
    if (above) {
      caption.pivot.y = caption.height
    }
    bindChartTarget(caption, body.id, options, 1)
    layers.labels.addChild(caption)
  }
}
