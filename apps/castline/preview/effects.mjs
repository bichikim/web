/* eslint-disable no-magic-numbers -- Spell colors, sizes, and motion are authored visual values. */
import * as THREE from 'three'
import {zoneDistance} from './layout.mjs'
import {meteorMaterial} from './meteor-material.mjs'
import {
  clamp,
  makeGlowTexture,
  makeMesh,
  particles,
  placeGlow,
  progress,
  pulse,
  random,
  ribbon,
  sprite,
  surface,
} from './primitives.mjs'
import {groundPoint, terrainEffects} from './terrain.mjs'

const center = groundPoint('center', 1.19)
const wallPoint = new THREE.Vector3(zoneDistance - 0.75, 0.83, 0)
const wallAxis = new THREE.Vector3(-1, 0, 0)
const boltAxis = new THREE.Vector3(0, 1, 0)
const fire = '#ff680e'
const ice = '#77dcff'
const lightning = '#a3a2ff'

const style = {
  fire: {core: '#ffd28b', glow: '#ff5508', trail: fire},
  lightning: {core: '#ddd5ff', glow: '#8a72ff', trail: lightning},
  water: {core: '#79e4ff', glow: '#189ff5', trail: '#44caff'},
}

const isFireBolt = ({element, kind}) => element === 'fire' && kind === 'bolt'

function shieldContactPoint(scenario, origin) {
  if (!isFireBolt(scenario)) {
    return wallPoint
  }
  const crossing = progress(wallPoint.x, origin.x, center.x)
  return origin.clone().lerp(center, crossing)
}

function positionOnPath(scenario, time, origin) {
  const {element, end, kind, release, shield} = scenario
  const destination = shield ? shieldContactPoint(scenario, origin) : center
  if (shield && time > end) {
    return destination.clone().lerp(center, progress(time, end, scenario.hit))
  }
  const fraction = progress(time, release, end)
  if (kind === 'meteor') {
    const vertical = scenario.direction === 'overhead'
    const ground = vertical ? groundPoint('center', 0.2) : destination
    const sky = vertical
      ? ground.clone().setY(6.3)
      : ground
          .clone()
          .add(new THREE.Vector3(-3.85, 0, -1.9))
          .setY(5.1)
    return sky.lerp(ground, vertical ? fraction ** 1.55 : fraction)
  }
  const point = origin.clone().lerp(destination, fraction)
  if (element === 'water') {
    point.y += Math.sin(fraction * Math.PI) * 0.23
  }
  return point
}

function trajectory(group) {
  const segments = 14
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array((segments + 1) * 3), 3),
  )
  const line = new THREE.Line(
    geometry,
    new THREE.LineDashedMaterial({
      dashSize: 0.15,
      depthWrite: false,
      gapSize: 0.12,
      opacity: 0.6,
      toneMapped: false,
      transparent: true,
    }),
  )
  line.frustumCulled = false
  group.add(line)
  return (scenario, time, origin) => {
    const {cancel, cueStart, element, end, kind, release} = scenario
    const casting = kind === 'meteor' && time >= cueStart && time < (cancel ?? release)
    const reacting = kind === 'bolt' && time >= release + 0.3 && time < release + 0.46
    line.visible = casting || reacting
    if (!line.visible) {
      return
    }
    const from = casting ? release : time
    const {position} = geometry.attributes
    for (let index = 0; index <= segments; index += 1) {
      const sample = THREE.MathUtils.lerp(from, end, index / segments)
      const {x, y, z} = positionOnPath(scenario, sample, origin)
      position.setXYZ(index, x, y, z)
    }
    position.needsUpdate = true
    line.computeLineDistances()
    line.material.color.set(element === 'water' ? ice : '#ffb57a')
  }
}

function projectileState(scenario, time) {
  const {
    cancel,
    chargeStart = scenario.release - 0.56,
    damage,
    element,
    end,
    hit,
    kind,
    release,
    shield,
    size,
  } = scenario
  const residual = shield && kind === 'bolt' && damage > 0
  const until = residual ? hit : end
  const moving = !cancel && time >= release && time < until
  const charging = time < (cancel ?? release) ? progress(time, chargeStart, release) : 0
  const radius =
    kind === 'meteor' ? (size === 'large' ? 0.53 : 0.26) : element === 'water' ? 0.24 : 0.17
  return {charging, moving, radius: radius * (residual && time >= end ? 0.54 : 1), residual}
}

function projectile(group, texture) {
  const fireBolt = makeMesh(
    group,
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, -3.9),
        new THREE.Vector2(0.44, -3.25),
        new THREE.Vector2(0.62, -2.6),
        new THREE.Vector2(0.48, -1.38),
        new THREE.Vector2(0, 0),
      ],
      8,
    ),
    new THREE.MeshBasicMaterial({color: style.fire.core, toneMapped: false}),
  )
  const droplet = makeMesh(
    group,
    new THREE.SphereGeometry(1, 28, 16),
    new THREE.MeshPhysicalMaterial({
      clearcoat: 1,
      color: '#1aaff5',
      emissive: '#176a9e',
      emissiveIntensity: 0.92,
      metalness: 0.29,
      roughness: 0.19,
    }),
  )
  const rock = makeMesh(group, new THREE.IcosahedronGeometry(1, 2), meteorMaterial)
  const heat = sprite(group, texture)
  const tail = ribbon(group, 18)
  const charge = sprite(group, texture)
  const light = new THREE.PointLight('#ffffff', 0, 2.6)
  const nodes = {fire: fireBolt, meteor: rock, water: droplet}
  const heading = new THREE.Vector3()
  const heatPoint = new THREE.Vector3()
  group.add(light)

  return (scenario, time, {camera, origin, tip}) => {
    const {element, end, kind, release} = scenario
    const colors = style[element]
    const {charging, moving, radius, residual} = projectileState(scenario, time)
    const point = moving ? positionOnPath(scenario, time, origin) : tip
    const node = nodes[kind === 'meteor' ? kind : element]
    const pointed = node === fireBolt
    heatPoint.copy(point)
    Object.values(nodes).forEach((item) => {
      item.visible = moving && node === item
    })
    if (moving) {
      node.position.copy(point)
      node.scale.setScalar(radius)
      if (pointed) {
        heading.subVectors(center, origin).normalize()
        node.quaternion.setFromUnitVectors(boltAxis, heading)
        heatPoint.addScaledVector(heading, -radius * 2.2)
      } else {
        node.rotation.set(time * 3.4, time * 2.3, time)
      }
    }
    placeGlow(charge, tip, {
      color: colors.glow,
      opacity: charging * 0.94,
      size: 0.24 + charging * 0.76,
    })
    placeGlow(heat, heatPoint, {
      color: colors.glow,
      opacity: moving ? (pointed ? 0.69 : 1) : 0,
      size: radius * (pointed ? 3.55 : 4.8),
    })
    light.position.copy(heatPoint)
    light.color.set(colors.glow)
    light.intensity = moving ? radius * 22 : charging * 3
    const tailStart = residual && time >= end ? end : release
    const tailDuration = kind === 'meteor' ? 0.31 : 0.24
    const points = moving
      ? Array.from({length: 19}, (_, index) => {
          const sample = Math.max(tailStart, time - (1 - index / 18) * tailDuration)
          return positionOnPath(scenario, sample, origin).addScaledVector(
            heading,
            pointed ? -radius * 2.4 : 0,
          )
        })
      : []
    tail(camera, points, {
      color: colors.trail,
      opacity: moving ? 0.88 : 0,
      taper: 0.05,
      width: radius * 0.72,
    })
  }
}

const shieldFragment = `
  uniform float clock;
  uniform float flash;
  varying vec2 coordinates;
  void main() {
    vec2 p = (coordinates - .5) * 2.;
    float d = length(p);
    float a = atan(p.y, p.x);
    float edge = exp(-abs(d - .93) * 58.);
    float filings = pow(max(0., cos(a * 14. + clock * 1.8)), 12.);
    float inset = exp(-abs(d - .77) * 46.) * (.32 + .68 * filings);
    float grid = pow(abs(sin(p.x * 21. + sin(p.y * 15.) * .7)), 15.)
      * smoothstep(.15, .92, d) * (1. - d);
    float ripple = exp(-abs(d - (1. - flash)) * 26.) * flash * 1.7;
    vec3 color = mix(vec3(.04, .49, .94), vec3(.77, .99, 1.), min(1., edge + inset + ripple));
    float alpha = min(1., .11 + edge * .85 + inset * .53 + grid * .26 + ripple);
    gl_FragColor = vec4(color, alpha * (1. - smoothstep(.96, 1., d)));
    #include <colorspace_fragment>
  }
`

function barrier(group, texture) {
  const node = surface(group, new THREE.PlaneGeometry(1.92, 1.86), shieldFragment, {
    blending: THREE.AdditiveBlending,
    uniforms: {clock: {value: 0}, flash: {value: 0}},
  })
  node.position.copy(wallPoint)
  node.rotation.y = -Math.PI / 2
  const wave = pulse(group)
  const chips = particles(group, 24)
  const flare = sprite(group, texture)
  return (shield, time, contactPoint) => {
    const contact = shield?.contact ?? Infinity
    const age = time - contact
    const decay = age >= 0 ? 1 - clamp(age / 0.32) : 1
    node.visible = Boolean(shield && time >= shield.start && (shield.remaining > 0 || age < 0.36))
    if (node.visible) {
      node.material.uniforms.clock.value = time
      node.material.uniforms.flash.value = age >= 0 ? decay : 0
      node.scale.setScalar(
        (0.65 + 0.35 * progress(time, shield.start, contact)) * (0.86 + 0.14 * decay),
      )
    }
    wave(contactPoint, {axis: wallAxis, color: ice, size: 1.06, time: age / 0.41})
    chips(contactPoint, {age, color: ice, extent: 0.93, length: 0.48, size: 0.036})
    placeGlow(flare, contactPoint, {color: ice, opacity: age >= 0 ? decay : 0, size: 1.42})
  }
}

function boltPoints(from, to, time, seed) {
  const count = 14
  const turn = Math.floor(time * 18)
  return Array.from({length: count + 1}, (_, index) => {
    const fraction = index / count
    const sway = fraction * (1 - fraction)
    const offset = new THREE.Vector3(
      0,
      (random(index + seed + turn) - 0.5) * sway * 1.4,
      (random(index * 7 + seed + turn) - 0.5) * sway * 1.3,
    )
    return from.clone().lerp(to, fraction).add(offset)
  })
}

function arcs(group, texture) {
  const main = ribbon(group, 14)
  const secondary = ribbon(group, 14)
  const side = ribbon(group, 14)
  const interrupt = ribbon(group, 14)
  const flash = sprite(group, texture)
  const spirit = makeMesh(
    group,
    new THREE.OctahedronGeometry(0.19),
    new THREE.MeshStandardMaterial({
      color: '#8bddfa',
      emissive: '#1561a5',
      emissiveIntensity: 0.88,
      roughness: 0.39,
    }),
  )
  const spiritGlow = sprite(group, texture)
  const ripple = pulse(group)

  return (scenario, time, {camera, tip}) => {
    const {cancel, hit, jump, jumpSlot, kind, release} = scenario
    const jolts = kind === 'chain'
    const at = jolts ? groundPoint(jumpSlot, 0.52) : new THREE.Vector3()
    const mainFade = jolts && time >= release ? 1 - progress(time, hit + 0.17, hit + 0.59) : 0
    const jumpFade = jolts && time >= jump ? 1 - progress(time, jump + 0.13, jump + 0.57) : 0
    const cutFade =
      cancel && time >= cancel - 0.12 ? 1 - progress(time, cancel - 0.05, cancel + 0.37) : 0
    main(camera, boltPoints(tip, center, time, 5), {
      color: lightning,
      opacity: mainFade,
      width: 0.094,
    })
    side(camera, boltPoints(tip, center, time, 92), {
      color: '#8079ff',
      opacity: mainFade * 0.55,
      width: 0.031,
    })
    secondary(camera, boltPoints(center, at, time, 49), {
      color: '#99ecff',
      opacity: jumpFade,
      width: 0.071,
    })
    const cutPath = boltPoints(center, tip, time * 0.4, 8).map((point, index) => {
      const arc = Math.sin((index * Math.PI) / 14)
      return point.add(new THREE.Vector3(0, arc * 0.56, arc * 0.22))
    })
    interrupt(camera, cutPath, {color: '#79e7d4', opacity: cutFade, taper: 0.09, width: 0.16})
    placeGlow(flash, cancel ? tip : center, {
      color: cancel ? '#9ffff1' : '#a7a3ff',
      opacity: Math.max(cutFade * 0.9, mainFade),
      size: 1.57,
    })
    spirit.visible = jolts
    spirit.position.copy(at).setY(0.52 + 0.055 * Math.sin(time * 4))
    spirit.rotation.set(time, time * 2, 0.1)
    spirit.material.emissiveIntensity = 0.88 + jumpFade * 2.7
    placeGlow(spiritGlow, at, {
      color: ice,
      opacity: jolts ? 0.42 + jumpFade * 0.67 : 0,
      size: 0.62 + jumpFade * 0.7,
    })
    ripple(groundPoint(jumpSlot ?? 'center', 0.08), {
      color: lightning,
      size: 0.67,
      time: jolts ? (time - jump) / 0.53 : -1,
    })
  }
}

function impacts(group, texture, showOpponentHit) {
  const wave = pulse(group)
  const secondWave = pulse(group)
  const debris = particles(group, 40)
  const white = sprite(group, texture)
  return (scenario, time) => {
    const {cancel, damage, element, hit, kind} = scenario
    const allowed = !cancel && (kind === 'meteor' || damage > 0)
    const age = allowed ? time - hit : -1
    const meteor = kind === 'meteor'
    const ground = groundPoint('center', 0.075)
    const point = meteor ? ground : center
    const extent = meteor ? (scenario.size === 'large' ? 2.28 : 1.25) : 0.95
    const colors = style[element]
    const color = element === 'water' ? '#65d7ff' : colors.trail
    const shine = age >= 0 ? 1 - clamp(age / 0.35) : 0
    wave(ground, {color, size: extent, time: age / 0.68})
    secondWave(ground, {color, opacity: 0.62, size: extent * 1.27, time: (age - 0.095) / 0.66})
    debris(point, {
      age,
      color: colors.core,
      extent,
      length: meteor ? 0.93 : 0.61,
      size: meteor ? 0.092 : 0.042,
    })
    placeGlow(white, point, {color: colors.glow, opacity: shine * 1.25, size: extent * 1.32})
    showOpponentHit(damage > 0 ? age : -1, colors.glow)
  }
}

export function createEffects(scene, showOpponentHit) {
  const group = new THREE.Group()
  const texture = makeGlowTexture()
  scene.add(group)
  const showTrajectory = trajectory(group)
  const showProjectile = projectile(group, texture)
  const showBarrier = barrier(group, texture)
  const showArcs = arcs(group, texture)
  const showImpact = impacts(group, texture, showOpponentHit)
  const showTerrain = terrainEffects(group, texture)

  return (scenario, time, view) => {
    showTrajectory(scenario, time, view.origin)
    showProjectile(scenario, time, view)
    const contactPoint = scenario.shield ? shieldContactPoint(scenario, view.origin) : wallPoint
    showBarrier(scenario.shield, time, contactPoint)
    showArcs(scenario, time, view)
    showImpact(scenario, time)
    return showTerrain(scenario, time, view.camera)
  }
}
