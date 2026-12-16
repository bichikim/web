/** @vitest-environment jsdom */
import {expect, test} from 'vitest'
import {createEmptyDocument} from '../../../create-empty-document'
import {createGpuView} from '../create-view'

test('should keep the Android view and picking aligned while the keyboard clips the stage', () => {
  let height = 800
  let width = 750
  const canvas = document.createElement('canvas')
  Object.defineProperties(canvas, {
    clientHeight: {get: () => height},
    clientWidth: {get: () => width},
  })
  const source = createEmptyDocument()
  const options = {canvas, document: source}
  const view = createGpuView(options, () => source, true)
  const camera = {relativeTo: 'fit', x: 17, y: -13, zoom: 1.8} as const
  view.setViewCamera(camera)
  view.setDisplayed(view.transform())
  const position = {x: 394, y: 380}
  const modelPoint = view.toDocumentPoint(position)

  height = 420
  view.setDisplayed(view.transform())
  expect(view.toDocumentPoint(position).x).toBeCloseTo(modelPoint.x)
  expect(view.toDocumentPoint(position).y).toBeCloseTo(modelPoint.y)

  width = 411
  const resized = createGpuView(options, () => source)
  resized.setViewCamera(camera)
  expect(view.transform()).toEqual(resized.transform())
})
