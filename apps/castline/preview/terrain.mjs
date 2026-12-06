/* eslint-disable no-magic-numbers -- Field dimensions, colors, and shader settings. */
import * as THREE from 'three'
import {slotNames, slotPosition, slotRadius} from './layout.mjs'
import {activeCells} from './scenarios.mjs'
import {clamp, makeMesh, placeGlow, random, sprite, surface} from './primitives.mjs'

export function groundPoint(slot, height = 0.052) {
  const [x, z] = slotPosition('opponent', slot)
  return new THREE.Vector3(x, height, z)
}

const terrainFragment = `
  uniform float clock;
  uniform float wet;
  varying vec2 coordinates;
  void main() {
    vec2 p = (coordinates - .5) * 2.;
    float radius = length(p);
    float boundary = 1. - smoothstep(.82, .995, radius);
    float rim = smoothstep(.74, .94, radius);
    float turbulence = sin(p.x * 13. - clock * 2. + sin(p.y * 7.))
      * cos(p.y * 16. + clock * 3. + sin(p.x * 9.));
    float hot = smoothstep(.42, .78, abs(turbulence));
    float wave = pow(.5 + .5 * sin(radius * 32. - clock * 5. + turbulence * .8), 8.);
    vec3 charcoal = mix(vec3(.19, .022, .006), vec3(1., .29, .028), hot);
    vec3 liquid = mix(vec3(.005, .15, .26), vec3(.065, .76, 1.), wave * .73);
    vec3 color = mix(charcoal, liquid, wet);
    gl_FragColor = vec4(color + rim * mix(vec3(.21, .042, .003), vec3(.01, .21, .3), wet),
      boundary * (.79 + .1 * wave));
    #include <colorspace_fragment>
  }
`

const flameFragment = `
  uniform float clock;
  uniform float phase;
  varying vec2 coordinates;
  void main() {
    float y = coordinates.y;
    float wind = sin(y * 6. - clock * 6. + phase) * .12 * y;
    float x = coordinates.x - .5 + wind;
    float width = .38 * (1. - y * .88);
    float chop = sin(y * 18. - clock * 9. + phase) * .075 * y;
    float intensity = 1. - smoothstep(width * .24, width, abs(x) + chop);
    float fade = (1. - smoothstep(.61, .99, y)) * smoothstep(.0, .09, y);
    vec3 color = mix(vec3(1., .067, .005), vec3(1., .82, .23), intensity * (1. - y * .64));
    gl_FragColor = vec4(color, intensity * fade * .74);
    #include <colorspace_fragment>
  }
`

function fieldAt(parent, slot) {
  const node = surface(parent, new THREE.PlaneGeometry(2, 2), terrainFragment, {
    uniforms: {clock: {value: 0}, wet: {value: 0}},
  })
  node.rotation.x = -Math.PI / 2
  node.position.copy(groundPoint(slot))
  node.scale.setScalar(slotRadius * 0.99)
  const flame = Array.from({length: 4}, (_, index) =>
    surface(parent, new THREE.PlaneGeometry(0.5, 0.92), flameFragment, {
      blending: THREE.AdditiveBlending,
      uniforms: {clock: {value: 0}, phase: {value: index * 1.77 + slotNames.indexOf(slot)}},
    }),
  )

  return (cell, time, camera) => {
    const burning = cell?.type === 'burning'
    node.visible = burning || cell?.type === 'water'
    node.material.uniforms.clock.value = time
    node.material.uniforms.wet.value = Number(!burning)
    const yaw = Math.atan2(camera.position.x - node.position.x, camera.position.z - node.position.z)
    flame.forEach((tongue, index) => {
      tongue.visible = burning
      const angle = index * 1.57 + 0.38
      const height = 0.42 + 0.16 * Math.sin(time * 4 + index)
      tongue.position
        .copy(node.position)
        .add(new THREE.Vector3(Math.cos(angle) * 0.36, height * 0.5, Math.sin(angle) * 0.36))
      tongue.scale.set(0.74 + 0.25 * Math.sin(time * 4 + index), height, 1)
      tongue.rotation.y = yaw
      tongue.material.uniforms.clock.value = time
    })
  }
}

function telemetry(parent, slot) {
  const line = makeMesh(
    parent,
    new THREE.RingGeometry(0.92, 1, 8),
    new THREE.MeshBasicMaterial({
      color: '#ffbd72',
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      transparent: true,
    }),
  )
  line.rotation.set(-Math.PI / 2, 0, Math.PI / 8)
  line.position.copy(groundPoint(slot, 0.066))
  line.scale.setScalar(slotRadius + 0.05)
  return (state, time) => {
    line.visible = state
    line.material.opacity = (slot === 'center' ? 0.8 : 0.44) + 0.15 * Math.sin(time * 10)
  }
}

function steamAt(parent, texture) {
  const sprites = Array.from({length: 13}, () => sprite(parent, texture, THREE.NormalBlending))
  const base = groundPoint('center')
  return (active, age) => {
    sprites.forEach((node, index) => {
      const rise = (age * 0.53 + random(index * 3 + 15)) % 1
      const spread = 0.27 + rise * 0.36
      const angle = index * 2.399963
      const point = base
        .clone()
        .add(
          new THREE.Vector3(Math.cos(angle) * spread, 0.12 + rise * 0.95, Math.sin(angle) * spread),
        )
      placeGlow(node, point, {
        color: index % 2 ? '#e5e6ef' : '#98b2c7',
        opacity: active ? Math.sin(rise * Math.PI) * 0.54 * clamp(age * 3 + 0.26) : 0,
        size: 0.44 + rise * 1.18,
      })
    })
  }
}

export function terrainEffects(parent, texture) {
  const fields = slotNames.map((slot) => fieldAt(parent, slot))
  const marks = slotNames.map((slot) => telemetry(parent, slot))
  const mist = steamAt(parent, texture)
  return (scenario, time, camera) => {
    const cells = activeCells(scenario, time)
    const warning =
      scenario.kind === 'meteor' &&
      time >= scenario.cueStart &&
      time < (scenario.cancel ?? scenario.hit)
    slotNames.forEach((slot, index) => {
      fields[index](
        cells.find((cell) => cell.slot === slot),
        time,
        camera,
      )
      marks[index](warning && (slot === 'center' || scenario.size === 'large'), time)
    })
    mist(
      cells.some(({type}) => type === 'steam'),
      Math.max(0, time - scenario.hit),
    )
    return cells
  }
}
