/* eslint-disable no-magic-numbers -- Geometry and falloff are tuned in scene units. */
import * as THREE from 'three'

export const clamp = (value) => THREE.MathUtils.clamp(value, 0, 1)
export const progress = (time, from, to) => clamp((time - from) / (to - from))

const up = new THREE.Vector3(0, 1, 0)
const normal = new THREE.Vector3(0, 0, 1)

export function makeMesh(group, geometry, material) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.visible = false
  group.add(mesh)
  return mesh
}

export function makeGlowTexture() {
  const size = 96
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const radius = Math.hypot(x / size - 0.5, y / size - 0.5) * 2
      const alpha = Math.max(0, Math.exp(-radius * radius * 6) - Math.exp(-6))
      const offset = (y * size + x) * 4
      data.set([255, 255, 255, alpha * 255], offset)
    }
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

export function sprite(group, texture, blending = THREE.AdditiveBlending) {
  const node = new THREE.Sprite(
    new THREE.SpriteMaterial({
      blending,
      depthWrite: false,
      map: texture,
      toneMapped: false,
      transparent: true,
    }),
  )
  group.add(node)
  node.visible = false
  return node
}

export function placeGlow(node, point, {color, opacity, size}) {
  node.visible = opacity > 0.005
  node.position.copy(point)
  node.scale.setScalar(size)
  node.material.color.set(color)
  node.material.opacity = opacity
}

const surfaceVertex = `
  varying vec2 coordinates;
  void main() {
    coordinates = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`

export function surface(group, geometry, fragmentShader, options) {
  return makeMesh(
    group,
    geometry,
    new THREE.ShaderMaterial({
      depthWrite: false,
      fragmentShader,
      side: THREE.DoubleSide,
      toneMapped: false,
      transparent: true,
      vertexShader: surfaceVertex,
      ...options,
    }),
  )
}

const ribbonFragment = `
  uniform vec3 tint;
  uniform float alpha;
  varying vec2 coordinates;
  void main() {
    float width = abs(coordinates.y * 2. - 1.);
    float bright = pow(1. - width, 4.);
    float edge = 1. - smoothstep(.16, 1., width);
    vec3 color = mix(tint, vec3(1., .98, .88), bright);
    gl_FragColor = vec4(color, alpha * edge * mix(.35, 1., coordinates.x));
    #include <colorspace_fragment>
  }
`

export function ribbon(group, segments = 18) {
  const buffer = new THREE.BufferGeometry()
  const positions = new Float32Array((segments + 1) * 6)
  const coordinates = []
  const indices = []
  for (let index = 0; index <= segments; index += 1) {
    coordinates.push(index / segments, 0, index / segments, 1)
    const first = index * 2
    if (index < segments) {
      indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3)
    }
  }
  buffer.setAttribute(
    'position',
    new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
  )
  buffer.setAttribute('uv', new THREE.Float32BufferAttribute(coordinates, 2))
  buffer.setIndex(indices)
  const node = surface(group, buffer, ribbonFragment, {
    blending: THREE.AdditiveBlending,
    uniforms: {alpha: {value: 0}, tint: {value: new THREE.Color()}},
  })
  node.frustumCulled = false
  const axis = new THREE.Vector3()
  const edge = new THREE.Vector3()
  const eye = new THREE.Vector3()

  return (camera, points, {color, opacity, taper = 1, width}) => {
    node.visible = opacity > 0.005
    if (!node.visible) {
      return
    }
    camera.getWorldDirection(eye)
    points.forEach((point, index) => {
      axis.subVectors(points[Math.min(index + 1, segments)], points[Math.max(index - 1, 0)])
      edge.crossVectors(axis, eye)
      if (edge.lengthSq() < 0.000001) {
        edge.crossVectors(axis, up)
      }
      const spread = width * THREE.MathUtils.lerp(taper, 1, index / segments)
      edge.normalize().multiplyScalar(spread)
      positions.set(
        [
          point.x + edge.x,
          point.y + edge.y,
          point.z + edge.z,
          point.x - edge.x,
          point.y - edge.y,
          point.z - edge.z,
        ],
        index * 6,
      )
    })
    node.material.uniforms.alpha.value = opacity
    node.material.uniforms.tint.value.set(color)
    buffer.attributes.position.needsUpdate = true
  }
}

export function pulse(group) {
  const node = makeMesh(
    group,
    new THREE.RingGeometry(0.8, 1, 72),
    new THREE.MeshBasicMaterial({
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      transparent: true,
    }),
  )
  return (point, {axis = up, color, opacity = 1, size, time}) => {
    node.visible = time >= 0 && time < 1 && opacity > 0
    if (!node.visible) {
      return
    }
    node.position.copy(point)
    node.quaternion.setFromUnitVectors(normal, axis)
    node.scale.setScalar(size * (0.19 + 0.81 * (1 - (1 - time) ** 2)))
    node.material.color.set(color)
    node.material.opacity = opacity * (1 - time) ** 1.25
  }
}

export function random(index) {
  const value = Math.sin(index * 23.567 + 11.33) * 41758.23
  return value - Math.floor(value)
}

export function particles(group, count) {
  const node = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({toneMapped: false}),
    count,
  )
  node.frustumCulled = false
  group.add(node)
  const marker = new THREE.Object3D()
  const color = new THREE.Color()

  return (point, {age, color: tint, extent, length, size, speed = 1}) => {
    node.visible = age >= 0 && age < length
    if (!node.visible) {
      return
    }
    const life = age / length
    color.set(tint)
    for (let index = 0; index < count; index += 1) {
      const phi = index * 2.399963
      const travel = (0.3 + random(index) * 0.7) * speed * (1 - (1 - life) ** 2)
      marker.position.set(
        point.x + Math.cos(phi) * travel * extent,
        point.y + travel * (0.33 + random(index + count) * 0.85) * extent - life ** 2 * 0.4,
        point.z + Math.sin(phi) * travel * extent,
      )
      marker.rotation.set(phi + life, phi * 2, life * 4)
      const scale = size * (0.46 + random(index * 2) * 0.69) * (1 - life) ** 0.76
      marker.scale.set(scale, scale * (1 + speed * 0.56), scale)
      marker.updateMatrix()
      node.setMatrixAt(index, marker.matrix)
      node.setColorAt(index, color)
    }
    node.instanceMatrix.needsUpdate = true
    node.instanceColor.needsUpdate = true
  }
}
