import {bindChartTarget} from './bind-chart-target'
import {Container} from 'pixi.js'
import {GALAXY_FRAME, galaxyCatalog, systemDistance} from '../game/generation/galaxy'
import {currentSystem} from '../game/state'
import type {SystemId} from '../game/types'
import type {ChartOptions} from './chart'
import {createChartLabel} from './chart-label'
import {type ChartViewport, projectPoint} from './chart-viewport'

import {themeColorNumber} from '../theme/theme'
const LABEL_GAP = 12
const DISTANCE_GAP = 24
export const createGalaxyLabels = (options: ChartOptions) => {
  const scene = new Container()
  const catalog = galaxyCatalog(options.state)
  const selected = options.selection.replace(/^star:/u, '') as SystemId
  const departure = currentSystem(options.state)
  const labels = [
    ...new Set([options.state.origin.system, options.state.candidate, selected, departure]),
  ].flatMap((id) => {
    const marker = id === null ? undefined : catalog.byId.get(id)
    if (marker === undefined) {
      return []
    }
    const label = createChartLabel(
      marker.name + (marker.id === options.state.candidate ? ' · B' : ''),
      {
        color: marker.id === selected ? themeColorNumber('paper') : themeColorNumber('muted'),
      },
    )
    bindChartTarget(label, marker.id, options, 1)
    scene.addChild(label)
    return [{label, marker}]
  })
  const from = departure === null ? undefined : catalog.byId.get(departure)
  const to = catalog.byId.get(selected)
  const text =
    departure === null ? '' : `${systemDistance(options.state, departure, selected).toFixed(1)}광년`
  const distance = createChartLabel(text, {align: 'center'})
  distance.visible = from !== undefined && to !== undefined && selected !== departure
  scene.addChild(distance)
  return {
    scene,
    updateViewport: (viewport: ChartViewport) => {
      const {fit, view} = viewport
      for (const {label, marker} of labels) {
        const point = projectPoint(
          {x: marker.x * GALAXY_FRAME.width, y: marker.y * GALAXY_FRAME.height},
          view,
        )
        label.position.set(point.x, point.y + LABEL_GAP / fit)
      }
      if (from !== undefined && to !== undefined) {
        const middle = projectPoint(
          {
            x: ((from.x + to.x) * GALAXY_FRAME.width) / 2,
            y: ((from.y + to.y) * GALAXY_FRAME.height) / 2,
          },
          view,
        )
        distance.position.set(middle.x, middle.y - DISTANCE_GAP / fit)
      }
    },
  }
}
