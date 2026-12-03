import {describe, expect, it} from 'vitest'
import {galaxyCatalog} from '../../game/generation/galaxy'
import {focusedCamera} from '../navigation-camera'
import {createStarField} from '../star-field'

describe('createStarField', () => {
  it('should cull deep camera geometry and reuse the original full-catalog data when returning to overview', () => {
    const world = {galaxy: 'barred' as const, seed: 731}
    const catalog = galaxyCatalog(world)
    const field = createStarField(catalog)
    const buffer = field.scene.geometry.getBuffer('aStar')
    const original = buffer.data
    field.updateCamera(focusedCamera('s-a', world), 700, 420, 1)
    expect(field.scene.geometry.instanceCount).toBeLessThan(10)
    field.updateCamera({scale: 1, x: 0, y: 0}, 700, 420, 1)
    expect(buffer.data).toBe(original)
    expect(field.scene.geometry.instanceCount).toBe(65536)
    field.updateCamera({scale: 2, x: 10, y: 10}, 700, 420, 1)
    expect(buffer.data).toBe(original)
    field.destroy()
  })
  it('should instance every reachable star and retain geometry and instance data across camera changes', () => {
    const catalog = galaxyCatalog({galaxy: 'legacy', seed: 731})
    const field = createStarField(catalog)
    const geometry = field.scene.geometry
    const instances = geometry.getBuffer('aStar')
    const data = instances.data
    expect(geometry.instanceCount).toBe(65536)
    expect(data.length).toBe(65536 * 3)
    expect(geometry.indexBuffer.data.length).toBe(6)
    const first = data[0]
    for (const scale of [0.5, 1, 10, 320]) {
      field.updateScale(scale)
    }
    expect(field.scene.geometry).toBe(geometry)
    expect(geometry.getBuffer('aStar').data).toBe(data)
    expect(data[0]).toBe(first)
    expect(data[0]).toBeCloseTo(catalog.systems[0].x * 700, 4)
    field.destroy()
  })
})
