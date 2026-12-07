import {GALAXY_FRAME} from '../game/generation/galaxy'
import type {CameraPoint, CameraView} from '../use-chart-camera'
export interface ChartViewport {
  readonly view: CameraView
  readonly fit: number
  readonly width: number
  readonly height: number
}
/** Rebase world positions in double precision before passing small coordinates to the renderer. */
export const projectPoint = (point: CameraPoint, view: CameraView): CameraPoint => ({
  x: GALAXY_FRAME.width / 2 + (point.x - GALAXY_FRAME.width / 2) * view.scale + view.x,
  y: GALAXY_FRAME.height / 2 + (point.y - GALAXY_FRAME.height / 2) * view.scale + view.y,
})
import {Rectangle} from 'pixi.js'

/** Canvas bounds in the coordinate space of a projected chart layer. */
export const chartArea = (
  {fit, height, width}: ChartViewport,
  origin: CameraPoint = {x: 0, y: 0},
  scale = 1,
): Rectangle =>
  new Rectangle(
    ((GALAXY_FRAME.width - width / fit) / 2 - origin.x) / scale,
    ((GALAXY_FRAME.height - height / fit) / 2 - origin.y) / scale,
    width / (fit * scale),
    height / (fit * scale),
  )
