import {sampleVertices} from '@winter-love/puppet/sampler'
import {pointAt} from '../../legs/surface/material.mjs'
import {crops, guideIds, settings} from './configuration'
import type {Entry} from './sdk'
import type {View} from './types'

export const createCompositor = (
  canvas: HTMLCanvasElement,
  entries: readonly Entry[],
  guides: () => boolean,
) => {
  const context = canvas.getContext('2d')
  if (context === null) {
    throw Error('Comparison requires a 2D canvas')
  }
  const drawing = context
  let view: View = 'sleeve'
  function drawGuides(entry: Entry, project: (point: number[]) => number[]) {
    if (!guides()) {
      return
    }
    const world = sampleVertices(entry.guideDocument, entry.player.getParameterValues())
    drawing.strokeStyle = '#0a8e9c'
    drawing.lineWidth = 1
    for (const probe of entry.guides.filter((probe) =>
      guideIds[view][entry.role].includes(probe.id),
    )) {
      const points = probe.sites.map((site) => pointAt(world.get(probe.id) ?? [], site.location))
      const sites = new Map(
        probe.sites.flatMap((site, index) =>
          site.grid ? [[site.grid.join(':'), points[index]] as const] : [],
        ),
      )
      drawing.beginPath()
      for (const [index, site] of [...probe.sites.entries()].filter(([, site]) => site.grid)) {
        const [row, column] = site.grid!
        for (const next of [
          [row, column + 1],
          [row + 1, column],
        ]) {
          const point = sites.get(next.join(':'))
          if (
            point &&
            (next[0] === row ? row % settings.stride === 1 : column % settings.stride === 1)
          ) {
            const [x, y] = project(points[index])
            drawing.moveTo(x, y)
            const [nextX, nextY] = project(point)
            drawing.lineTo(nextX, nextY)
          }
        }
      }
      drawing.stroke()
    }
  }
  function compose(next: View) {
    view = next
    if (entries.length !== settings.columns || entries.some((entry) => !entry.camera)) {
      return
    }
    drawing.fillStyle = '#efefef'
    drawing.fillRect(0, 0, canvas.width, canvas.height)
    for (const [index, entry] of entries.entries()) {
      const {camera} = entry
      if (camera === undefined) {
        return
      }
      const crop = crops[view][entry.role]
      const scale = Math.min(
        (settings.column - settings.padding * 2) / crop.width,
        (canvas.height - settings.heading - settings.padding) / crop.height,
      )
      const width = crop.width * scale
      const height = crop.height * scale
      const left = index * settings.column + (settings.column - width) / 2
      const top = settings.heading + (canvas.height - settings.heading - height) / 2
      drawing.drawImage(
        entry.surface,
        0,
        0,
        crop.width * camera.zoom * settings.resolution,
        crop.height * camera.zoom * settings.resolution,
        left,
        top,
        width,
        height,
      )
      drawing.save()
      drawing.beginPath()
      drawing.rect(left, top, width, height)
      drawing.clip()
      drawGuides(entry, ([x, y]) => [left + (x - crop.x) * scale, top + (y - crop.y) * scale])
      drawing.restore()
      drawing.fillStyle = '#244b5a'
      drawing.font = '22px sans-serif'
      drawing.textAlign = 'center'
      drawing.fillText(entry.label, index * settings.column + settings.column / 2, settings.labelY)
    }
  }

  return compose
}
