/* eslint-disable no-magic-numbers -- The duel framing uses authored camera values. */
import * as THREE from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {landscapeFarPlane} from './landscape.mjs'

const fieldOfView = 35
const minimumHorizontalField = THREE.MathUtils.degToRad(54)
const arrowStep = Math.PI / 15

export function createBattleCamera(center, canvas) {
  const camera = new THREE.PerspectiveCamera(fieldOfView, 1, 0.1, landscapeFarPlane)
  const lift = new THREE.Vector3(0, 1.04, 0)
  const pivot = new THREE.Vector3()
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.enableZoom = false
  controls.minPolarAngle = 0.68
  controls.maxPolarAngle = Math.PI / 2 - 0.08
  function focus(on) {
    const sign = on.x > 0 ? -1 : 1
    pivot.copy(on).add(lift)
    camera.position.copy(pivot).add(new THREE.Vector3(-3.85 * sign, 1.52, 2.92 * sign))
    controls.target.copy(pivot)
    controls.update()
  }
  focus(center)

  const rotate = {
    ArrowDown: () => controls.rotateUp(-arrowStep),
    ArrowLeft: () => controls.rotateLeft(arrowStep),
    ArrowRight: () => controls.rotateLeft(-arrowStep),
    ArrowUp: () => controls.rotateUp(arrowStep),
  }
  canvas.addEventListener('keydown', (event) => {
    if (controls.enabled && Object.hasOwn(rotate, event.key)) {
      event.preventDefault()
      rotate[event.key]()
    }
  })

  function frame(width, height) {
    const aspect = width / height
    const verticalField = 2 * Math.atan(Math.tan(minimumHorizontalField / 2) / aspect)
    camera.fov = Math.max(fieldOfView, THREE.MathUtils.radToDeg(verticalField))
    camera.aspect = aspect
    camera.setViewOffset(width, height, width * 0.13, -height * 0.08, width, height)
    return camera
  }

  return {camera, controls, focus, frame}
}
