import 'pixi.js/events'
import {Bounds, Container, EventBoundary, FederatedPointerEvent, Text} from 'pixi.js'
import {GALAXY_FRAME, galaxyCatalog} from '../../game/generation/galaxy'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {createGame} from '../../game/create'
import {focusedCamera} from '../navigation-camera'
import {createGalaxyLayer} from '../galaxy'

// GPU uploads are verified in the browser; this target owns annotations and input routing.
beforeEach(() => {
  vi.spyOn(Container.prototype, 'worldTransform', 'get').mockImplementation(
    function worldTransform(this: Container) {
      return this.getGlobalTransform()
    },
  )
  // Browser font metrics are outside this scene's input-routing contract.
  vi.spyOn(Text.prototype, 'bounds', 'get').mockImplementation(function bounds(this: Text) {
    const result = new Bounds()
    result.addFrame(-60 * this.anchor.x, 0, 60 * (1 - this.anchor.x), 14)
    return result
  })
  vi.spyOn(Text.prototype, 'width', 'get').mockReturnValue(60)
  vi.spyOn(Text.prototype, 'height', 'get').mockReturnValue(14)
})
const initial = createGame({cause: 'flare', seed: 731})
describe('createGalaxyLayer', () => {
  it('should select a system by its name without falling through to the nearest star', () => {
    const state = initial
    const onSelect = vi.fn()
    const onHover = vi.fn()
    const layer = createGalaxyLayer(
      {onHover, onSelect, selection: state.origin.system, state, view: 'galaxy'},
      {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
    )
    layer.updateViewport(
      {fit: 1, height: 420, view: focusedCamera(state.origin.system, state), width: 700},
      1,
    )
    const name = layer.scene
      .getChildrenByLabel('chart-label', true)
      .find((item) =>
        item.children.some(
          (child) =>
            child instanceof Text &&
            child.text === galaxyCatalog(state).byId.get(state.origin.system)!.name,
        ),
      )!
    const bounds = name.getBounds()
    const boundary = new EventBoundary(layer.scene)
    const target = boundary.hitTest(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
    expect(target === name).toBe(true)
    const event = new FederatedPointerEvent(boundary)
    event.global.set(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
    // A real pointer sequence is covered in the browser; this checks the label's own target contract.
    name.emit('pointertap', event)
    expect(onSelect).toHaveBeenLastCalledWith(state.origin.system)
    name.emit('pointermove', event)
    expect(onHover).toHaveBeenLastCalledWith(state.origin.system)
    layer.scene.destroy({children: true})
  })

  it('should forward the pointed star immediately without changing selection or creating details', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const target = galaxyCatalog(state).byId.get('s-1')!
    const onSelect = vi.fn()
    const onHover = vi.fn()
    const layer = createGalaxyLayer(
      {onHover, onSelect, selection: state.origin.system, state, view: 'galaxy'},
      {destroy: vi.fn(), scene: new Container(), updateScale: vi.fn()},
    )
    layer.updateViewport({fit: 1, height: 420, view: {scale: 1, x: 0, y: 0}, width: 700}, 1)
    const event = new FederatedPointerEvent(new EventBoundary(layer.scene))
    event.global.set(target.x * GALAXY_FRAME.width, target.y * GALAXY_FRAME.height)
    layer.scene.emit('pointermove', event)
    expect(onHover).toHaveBeenLastCalledWith(target.id)
    expect(onSelect).not.toHaveBeenCalled()
    layer.scene.emit('pointerout', event)
    expect(onHover).toHaveBeenLastCalledWith(null)
    expect(state.stars).toHaveLength(1)
    layer.scene.destroy({children: true})
  })
  it('should keep annotations bounded and update the shared field without creating system details', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const updateScale = vi.fn()
    const field = {destroy: vi.fn(), scene: new Container(), updateScale}
    const layer = createGalaxyLayer(
      {onSelect: vi.fn(), selection: 's-0', state, view: 'galaxy'},
      field,
    )
    expect(layer.scene.children).toHaveLength(3)
    expect(layer.scene.children.flatMap((child) => child.children).length).toBeLessThan(12)
    layer.updateViewport({fit: 1, height: 420, view: {scale: 1, x: 0, y: 0}, width: 700}, 1)
    expect(updateScale).toHaveBeenLastCalledWith(1)
    layer.updateViewport({fit: 1, height: 420, view: {scale: 320, x: 0, y: 0}, width: 700}, 0)
    expect(updateScale).toHaveBeenLastCalledWith(320)
    expect(layer.scene.eventMode).toBe('none')
    const points = field.scene.parent!
    expect(points.visible).toBe(false)
    expect(points.alpha).toBe(0)
    layer.updateViewport({fit: 1, height: 420, view: {scale: 160, x: 0, y: 0}, width: 700}, 0.4)
    expect(points.visible).toBe(true)
    expect(points.alpha).toBe(0.4)
    layer.updateViewport({fit: 1, height: 420, view: {scale: 1, x: 0, y: 0}, width: 700}, 1)
    expect(points.visible).toBe(true)
    expect(points.alpha).toBe(1)
    expect(state.stars).toHaveLength(1)
    layer.scene.destroy({children: true})
  })
})
