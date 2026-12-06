/* eslint-disable no-magic-numbers -- Landscape dimensions, tints, and shader values are art direction. */
import * as THREE from 'three'
import {random} from './primitives.mjs'

export const landscapeFarPlane = 110

export async function loadLandscapeTextures(renderer) {
  const loader = new THREE.TextureLoader()
  const load = async (url, repeat) => {
    try {
      const texture = await loader.loadAsync(url.href)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
      if (repeat) {
        texture.wrapS = THREE.MirroredRepeatWrapping
        texture.wrapT = THREE.MirroredRepeatWrapping
        texture.repeat.set(...repeat)
      }
      return texture
    } catch {
      return null
    }
  }
  const [flagstone, masonry, panorama] = await Promise.all([
    load(new URL('../assets/environment/flagstone.webp', import.meta.url), [3.2, 1.6]),
    load(new URL('../assets/environment/masonry.webp', import.meta.url), [1, 1]),
    load(new URL('../assets/environment/panorama.webp', import.meta.url)),
  ])
  return {flagstone, masonry, panorama}
}

const worldPositionVertex = `
  varying vec3 worldPosition;
  void main() {
    worldPosition = (modelMatrix * vec4(position, 1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPosition, 1.);
  }
`

const noise = `
  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * .1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float noise(vec2 p) {
    vec2 cell = floor(p);
    vec2 t = smoothstep(0., 1., fract(p));
    return mix(mix(hash(cell), hash(cell + vec2(1., 0.)), t.x),
               mix(hash(cell + vec2(0., 1.)), hash(cell + vec2(1., 1.)), t.x), t.y);
  }
`

function atmosphere(panorama) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(76, 32, 20),
    new THREE.ShaderMaterial({
      defines: panorama ? {HAS_PANORAMA: true} : {},
      depthWrite: false,
      fragmentShader: `
        uniform sampler2D panorama;
        varying vec3 worldPosition;
        ${noise}
        void main() {
          vec3 view = normalize(worldPosition);
          float altitude = view.y;
          float light = .5 + .5 * dot(view.xz, vec2(-.53, -.85));
          vec3 horizon = mix(vec3(.086, .133, .16), vec3(.22, .174, .15), light);
          vec3 zenith = vec3(.029, .063, .093);
          vec3 color = mix(horizon, zenith, smoothstep(-.05, .55, altitude));
          vec2 cloud = view.xz * 6. / (abs(altitude) * 2. + .78);
          float detail = noise(cloud) * .63 + noise(cloud * 2.4) * .27 + noise(cloud * 5.1) * .1;
          float band = smoothstep(-.045, .15, altitude) * (1. - smoothstep(.19, .46, altitude));
          color += vec3(.083, .082, .09) * smoothstep(.48, .83, detail) * band;
          #ifdef HAS_PANORAMA
            float longitude = atan(view.z, view.x) / 6.283185 + .44;
            float u = 1. - abs(2. * fract(longitude) - 1.);
            float v = clamp(.55 + altitude * 1.65, .02, .98);
            vec3 painted = texture2D(panorama, vec2(u, v)).rgb;
            float valley = 1. - smoothstep(-.35, -.1, altitude);
            color = mix(painted * .84, color, .16 + valley * .7);
          #endif
          gl_FragColor = vec4(color, 1.);
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      uniforms: {panorama: {value: panorama}},
      vertexShader: worldPositionVertex,
    }),
  )
}

function highlands(flagstone, panorama) {
  const color = new THREE.ShaderMaterial({
    defines: {
      ...(flagstone ? {HAS_STONE: true} : {}),
      ...(panorama ? {HAS_PANORAMA: true} : {}),
    },
    depthWrite: !panorama,
    fragmentShader: `
      uniform sampler2D flagstone;
      varying vec3 worldPosition;
      ${noise}
      void main() {
        vec2 at = worldPosition.xz;
        float r = length(at);
        float surfaceNoise = noise(at * .48) * .6 + noise(at * 2.4) * .28 + noise(at * 6.2) * .12;
        vec3 slope = mix(vec3(.024, .036, .044), vec3(.064, .079, .085), surfaceNoise);
        #ifdef HAS_STONE
          vec3 painted = texture2D(flagstone, at * .16).rgb;
          slope = mix(slope, painted * vec3(.39, .44, .52), .65);
        #endif
        vec3 mist = vec3(.108, .135, .15);
        float opacity = 1.;
        #ifdef HAS_PANORAMA
          float edge = length(at / vec2(21., 15.)) + surfaceNoise * .11;
          opacity = 1. - smoothstep(.70, 1.12, edge);
          if (opacity < .005) discard;
        #endif
        gl_FragColor = vec4(mix(slope, mist, smoothstep(9., 38., r) * .62), opacity);
        #include <colorspace_fragment>
      }
    `,
    transparent: Boolean(panorama),
    uniforms: {flagstone: {value: flagstone}},
    vertexShader: worldPositionVertex,
  })
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(145, 145), color)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -1.04
  return ground
}

function ridge({radius, height, seed, upper, lower}) {
  const count = 86
  const fullTurn = Math.PI * 2
  const rock = new THREE.Color(upper)
  const haze = new THREE.Color(lower)
  const columns = Array.from({length: count}, (_, index) => {
    const angle = (index / count) * fullTurn
    const drift = random(seed + index * 3)
    const distance = radius + drift * 4
    const crest =
      height * (0.35 + 0.31 * Math.sin(angle * 5 + seed) ** 2 + 0.36 * random(seed + index * 7))
    const point = (r, y) => new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r)
    return [
      point(distance, crest),
      point(distance - 4.8 - drift, crest * 0.38),
      point(distance - 9, -1.08),
    ]
  })
  const vertices = []
  const colors = []
  const triangle = (points, tints) => {
    points.forEach((point) => vertices.push(...point.toArray()))
    tints.forEach((tint) => colors.push(...tint.toArray()))
  }
  columns.forEach(([peak, shoulder, foot], index) => {
    const [nextPeak, nextShoulder, nextFoot] = columns[(index + 1) % count]
    const light = 0.87 + random(seed + index) * 0.22
    const top = rock.clone().multiplyScalar(light)
    const middle = top.clone().lerp(haze, 0.28)
    const flank = middle.clone().lerp(top, 0.45)
    triangle([peak, nextPeak, shoulder], [top, top, middle])
    triangle([nextPeak, nextShoulder, shoulder], [top, flank, flank])
    triangle([shoulder, nextShoulder, foot], [middle, flank, haze])
    triangle([nextShoulder, nextFoot, foot], [middle, haze, haze])
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({side: THREE.DoubleSide, toneMapped: false, vertexColors: true}),
  )
}

function arch() {
  const shape = new THREE.Shape()
  shape.moveTo(-1.26, -0.04)
  shape.lineTo(-1.26, 1.39)
  shape.quadraticCurveTo(-1.24, 2.33, 0, 2.99)
  shape.quadraticCurveTo(1.24, 2.33, 1.26, 1.39)
  shape.lineTo(1.26, -0.04)
  shape.lineTo(0.91, -0.04)
  shape.lineTo(0.91, 1.39)
  shape.quadraticCurveTo(0.9, 2.14, 0, 2.62)
  shape.quadraticCurveTo(-0.9, 2.14, -0.91, 1.39)
  shape.lineTo(-0.91, -0.04)
  shape.closePath()
  return new THREE.ExtrudeGeometry(shape, {
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.035,
    bevelThickness: 0.04,
    curveSegments: 8,
    depth: 0.45,
  }).translate(0, 0, -0.225)
}

function ruins(masonry) {
  const site = new THREE.Group()
  const stone = new THREE.MeshStandardMaterial({
    bumpMap: masonry,
    bumpScale: 0.082,
    color: masonry ? '#8e9aa5' : '#333d44',
    map: masonry,
    roughness: 0.94,
  })
  const trim = new THREE.MeshStandardMaterial({
    bumpMap: masonry,
    bumpScale: 0.056,
    color: masonry ? '#aeaaa4' : '#424e53',
    map: masonry,
    roughness: 0.9,
  })
  const blockGeometry = new THREE.BoxGeometry()
  const archGeometry = arch()
  const block = (group, at, size, material = stone) => {
    const mesh = new THREE.Mesh(blockGeometry, material)
    mesh.position.fromArray(at)
    mesh.scale.fromArray(size)
    group.add(mesh)
    return mesh
  }

  const foundation = new THREE.Mesh(new THREE.CylinderGeometry(7.41, 7.66, 0.84, 8), stone)
  foundation.rotation.y = Math.PI / 8
  const base = new THREE.Group()
  base.scale.set(1.52, 1, 0.75)
  foundation.position.y = -0.68
  base.add(foundation)
  site.add(base)

  const entrances = new Set([0, 2, 5, 7])
  Array.from({length: 9}, (_, index) => {
    const assembly = new THREE.Group()
    const angle = index * ((Math.PI * 2) / 9) + 0.43
    assembly.position.set(Math.cos(angle) * 14.2, -0.96, Math.sin(angle) * 9.4)
    assembly.rotation.y = -angle - Math.PI / 2
    block(assembly, [0, 0.08, 0], [2.94, 0.25, 1.03])
    if (entrances.has(index)) {
      const portal = new THREE.Mesh(archGeometry, stone)
      portal.position.y = 0.22
      assembly.add(portal)
      for (const x of [-1.08, 1.08]) {
        block(assembly, [x, 0.31, 0], [0.63, 0.2, 0.72], trim)
        block(assembly, [x, 1.62, 0], [0.47, 0.1, 0.55], trim)
      }
      block(assembly, [0, 3.14, 0], [0.18, 0.24, 0.52], trim)
    } else {
      const remnants = [-1.06, -0.54, 0, 0.57, 1.05]
      remnants.forEach((x, segment) => {
        const height = 0.26 + random(index * 7 + segment) * 0.79
        const stump = block(assembly, [x, 0.19 + height / 2, 0], [0.56, height, 0.61])
        stump.rotation.z = (random(index + segment * 5) - 0.5) * 0.18
      })
    }
    return assembly
  }).forEach((assembly) => site.add(assembly))
  return site
}

export function createLandscape(scene, {flagstone = null, masonry = null, panorama = null} = {}) {
  scene.add(
    atmosphere(panorama),
    highlands(flagstone, panorama),
    ...(panorama
      ? []
      : [
          ridge({height: 9.8, lower: '#596b75', radius: 56, seed: 19, upper: '#78858b'}),
          ridge({height: 6.9, lower: '#536570', radius: 40, seed: 34, upper: '#586976'}),
          ridge({height: 4.6, lower: '#40515a', radius: 27, seed: 67, upper: '#3e515d'}),
        ]),
    ruins(masonry),
  )
}
