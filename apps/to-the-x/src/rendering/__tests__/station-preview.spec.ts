/** @vitest-environment jsdom */
import assert from 'node:assert/strict'
import {Mesh3D, View3D} from '@pixi/3d'
import {Graphics} from 'pixi.js'
import {expect, it} from 'vitest'
import {DEFAULT_PALETTE} from '../../theme/colors'
import {createStationPreview} from '../station-preview'

it('should apply the supplied station palette and recolor the same geometry', () => {
  const initial = {...DEFAULT_PALETTE, 'hull-face': '#224466', paper: '#665544'}
  const station = createStationPreview(731, 1, initial)
  try {
    const stars = station.scene.children.find((child) => child instanceof Graphics)
    const view = station.scene.children.find((child) => child instanceof View3D)
    assert.ok(stars && view)
    const hull = view.root.children.find(
      (child: unknown) => child instanceof Mesh3D && child.material.baseColor === 0x224466,
    )
    assert.ok(hull instanceof Mesh3D)
    expect(stars.tint).toBe(0x665544)
    const geometry = hull.geometry

    station.recolor({...initial, 'hull-face': '#882244', paper: '#447766'})

    expect(view.root.children).toContain(hull)
    expect(hull.geometry).toBe(geometry)
    expect(hull.material.baseColor).toBe(0x882244)
    expect(stars.tint).toBe(0x447766)
  } finally {
    station.destroy()
  }
})
