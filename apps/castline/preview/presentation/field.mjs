/* eslint-disable no-magic-numbers -- Scene geometry and color palettes are visual settings. */
import * as THREE from 'three'
import {slotNames, slotPosition, slotRadius} from '../layout.mjs'
import {makeMesh} from '../primitives.mjs'

export const manaColors = {
  dark: '#9c6aea',
  earth: '#dfb87e',
  fire: '#ff7735',
  light: '#ffe7a4',
  mana: '#9cf2d7',
  water: '#50cfff',
  wind: '#a1e3d2',
}

const groundColors = {
  burning: '#e76127',
  'dark-liquid': '#8c49be',
  'dark-smoke': '#694d93',
  frozen: '#b7f5ff',
  'holy-water': '#ffe69c',
  lava: '#fc6f27',
  steam: '#afc7dc',
  water: '#3ca5ee',
}

const sides = ['wizard', 'opponent']

export function pointAt({side, position}, altitude = 0.08) {
  const [x, z] = slotPosition(side, position)
  return new THREE.Vector3(x, altitude, z)
}

function makeGround(scene, side, position) {
  const base = pointAt({position, side}, 0.055)
  const material = new THREE.MeshBasicMaterial({
    depthWrite: false,
    opacity: 0.32,
    transparent: true,
  })
  const disc = makeMesh(scene, new THREE.CircleGeometry(slotRadius * 0.82, 32), material)
  disc.position.copy(base)
  disc.rotation.x = -Math.PI / 2
  const outline = makeMesh(
    scene,
    new THREE.RingGeometry(slotRadius * 0.73, slotRadius * 0.86, 32),
    material.clone(),
  )
  outline.position.copy(base).setY(0.064)
  outline.rotation.x = -Math.PI / 2
  return (ground, time) => {
    disc.visible = Boolean(ground)
    outline.visible = disc.visible
    if (ground) {
      const color = groundColors[ground.status]
      disc.material.color.set(color)
      outline.material.color.set(color)
      outline.material.opacity = 0.58 + Math.sin(time * 8) * 0.12
    }
  }
}

function dragonModel() {
  const node = new THREE.Group()
  const skin = new THREE.MeshStandardMaterial({
    color: '#673157',
    emissive: '#2c183f',
    roughness: 0.65,
  })
  const wings = new THREE.MeshStandardMaterial({color: '#af6379', side: THREE.DoubleSide})
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.37, 1), skin)
  body.scale.set(0.75, 0.65, 1.6)
  node.add(body)
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), skin)
  head.position.set(0, 0.16, 0.47)
  node.add(head)
  for (const sign of [-1, 1]) {
    const wing = new THREE.Shape()
    wing.moveTo(0, 0)
    wing.lineTo(sign * 1.04, 0.39)
    wing.lineTo(sign * 0.85, 0)
    wing.lineTo(sign * 0.47, -0.06)
    wing.lineTo(sign * 0.34, -0.34)
    wing.closePath()
    const plane = new THREE.Mesh(new THREE.ShapeGeometry(wing), wings)
    plane.rotation.x = -0.9
    node.add(plane)
  }
  return node
}

export function createField(scene) {
  const readiness = sides.map((side) =>
    slotNames.map((position) => makeGround(scene, side, position)),
  )
  const units = new Map()
  const gemstones = new THREE.OctahedronGeometry(0.22)
  const boulder = new THREE.DodecahedronGeometry(0.49, 0)
  const shell = new THREE.MeshStandardMaterial({roughness: 0.65})

  function removeUnit(id, node) {
    const materials = new Set()
    node.traverse((child) => {
      if (child.isMesh) {
        if (child.geometry !== boulder && child.geometry !== gemstones) {
          child.geometry.dispose()
        }
        materials.add(child.material)
      }
    })
    for (const material of materials) {
      material.dispose()
    }
    scene.remove(node)
    units.delete(id)
  }

  function update(state, time) {
    readiness.forEach((positions, side) =>
      positions.forEach((draw, index) => draw(state.terrain[sides[side]][slotNames[index]], time)),
    )
    const alive = new Set(state.summons.map(({id}) => id))
    units.forEach(({node}, id) => {
      if (!alive.has(id)) {
        removeUnit(id, node)
      }
    })
    for (const unit of state.summons) {
      const dragon = unit.spell === 'summon-dragon'
      const rock = unit.spell === 'summon-boulder'
      const cached = units.get(unit.id)
      let node = cached?.node
      if (!cached || cached.spell !== unit.spell || cached.element !== unit.element) {
        if (cached) {
          removeUnit(unit.id, cached.node)
        }
        node = dragon ? dragonModel() : new THREE.Mesh(rock ? boulder : gemstones, shell.clone())
        if (!dragon) {
          node.material.color.set(rock ? '#9a8a7d' : manaColors[unit.element])
          if (!rock) {
            node.material.emissive.set(manaColors[unit.element]).multiplyScalar(0.26)
          }
        }
        node.castShadow = true
        units.set(unit.id, {element: unit.element, node, spell: unit.spell})
        scene.add(node)
      }
      const float = rock ? 0 : Math.sin(time * 5) * 0.048
      node.position.copy(pointAt(unit, (dragon ? 2.25 : rock ? 0.43 : 0.61) + float))
      node.rotation.y = dragon ? (unit.side === 'wizard' ? Math.PI / 2 : -Math.PI / 2) : time * 0.9
    }
  }
  return update
}
