import type {TouchPoint} from './types'

export const canvasPoint = (canvas: HTMLCanvasElement, point: TouchPoint): TouchPoint => {
  const bounds = canvas.getBoundingClientRect()
  const width = bounds.width || 1
  const height = bounds.height || 1
  return {
    x: ((point.x - bounds.left) * (canvas.clientWidth || width)) / width,
    y: ((point.y - bounds.top) * (canvas.clientHeight || height)) / height,
  }
}
