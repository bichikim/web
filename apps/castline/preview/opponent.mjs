/* eslint-disable no-magic-numbers -- Color and hit flash are authored visual values. */
import * as THREE from 'three'
import {progress} from './primitives.mjs'

const palette = `
  #include <color_fragment>
  vec3 originalDye = diffuseColor.rgb;
  float coolDye = (originalDye.b - originalDye.r) / max(.09, originalDye.b);
  float dyedArea = smoothstep(.045, .34, coolDye);
  float luma = dot(originalDye, vec3(.2126, .7152, .0722));
  vec3 copperDye = luma * vec3(1.60, .60, .43);
  diffuseColor.rgb = mix(originalDye, copperDye, dyedArea);
`

export function opponentMaterials(root) {
  const materials = new Map()
  function recolor(material) {
    if (!materials.has(material)) {
      const copy = material.clone()
      copy.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', palette)
      }
      materials.set(material, copy)
    }
    return materials.get(material)
  }

  root.traverse((node) => {
    if (!node.isMesh) {
      return
    }
    const variant = (material) =>
      node.isSkinnedMesh || material.name.startsWith('Indigo glove') ? recolor(material) : material
    node.material = Array.isArray(node.material)
      ? node.material.map(variant)
      : variant(node.material)
  })
  return [...materials.values()]
}

export function createOpponent(root, hitClip) {
  const materials = opponentMaterials(root)
  const mixer = new THREE.AnimationMixer(root)
  const action = mixer.clipAction(hitClip).setLoop(THREE.LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  const {duration} = hitClip
  let poseTime
  return (age, color) => {
    const sample = THREE.MathUtils.clamp(age, 0, duration)
    if (sample !== poseTime) {
      action.paused = false
      mixer.setTime(sample)
      poseTime = sample
    }
    const flash = age >= 0 ? 0.44 * (1 - progress(age, 0, 0.18)) : 0
    materials.forEach((material) => {
      material.emissive.set(color)
      material.emissiveIntensity = flash
    })
  }
}
