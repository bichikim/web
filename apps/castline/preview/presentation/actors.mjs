/* eslint-disable no-magic-numbers -- Clip timings and pose offsets are in scene units. */
import * as THREE from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js'
import {modelUrl} from '../arena.mjs'
import {zoneDistance} from '../layout.mjs'
import {opponentMaterials} from '../opponent.mjs'

const clipIds = {
  casting: 'Staff Channel',
  hit: 'Staff Hit',
  instant: 'Staff Cast',
  meteor: 'Staff Meteor',
}

function mountActor(scene, model, animations, side) {
  const player = side === 'wizard'
  model.position.set(player ? -zoneDistance : zoneDistance, 0.03, 0)
  model.rotation.y = player ? Math.PI / 2 : -Math.PI / 2
  model.traverse((node) => {
    if (node.isMesh) {
      node.castShadow = true
      node.receiveShadow = true
    }
    if (node.isSkinnedMesh) {
      node.frustumCulled = false
    }
  })
  scene.add(model)

  if (!player) {
    opponentMaterials(model)
  }
  const focus = model.getObjectByName('StaffFocus')
  const mixer = new THREE.AnimationMixer(model)
  const clips = Object.fromEntries(
    Object.entries(clipIds).map(([id, name]) => {
      const clip = animations.find((value) => value.name === name)
      if (!clip || !focus) {
        throw new Error('마법사 시전 동작을 찾을 수 없습니다.')
      }
      const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1)
      action.clampWhenFinished = true
      return [id, {action, duration: clip.duration}]
    }),
  )
  const meta = focus.userData
  const timings = {
    casting: {hold: meta.castingHoldSeconds, release: meta.castingReleaseSeconds},
    instant: {hold: 0, release: meta.releaseSeconds},
    meteor: {hold: meta.meteorHoldSeconds, release: meta.meteorReleaseSeconds},
  }
  const tip = new THREE.Vector3()
  const origins = {}
  let active
  function pose(id, time, airborne = false) {
    const motion = clips[id]
    if (active !== motion) {
      active?.action.stop()
      motion.action.reset().play()
      active = motion
    }
    model.position.y = airborne ? 0.39 : 0.03
    motion.action.paused = false
    mixer.setTime(THREE.MathUtils.clamp(time, 0, motion.duration))
    return focus.getWorldPosition(tip)
  }
  for (const [id, timing] of Object.entries(timings)) {
    origins[id] = pose(id, timing.release).clone()
  }
  pose('instant', 0)
  return {
    durations: Object.fromEntries(Object.entries(clips).map(([id, clip]) => [id, clip.duration])),
    origins,
    pose,
    timings,
  }
}

export async function loadActors(scene) {
  const {animations, scene: model} = await new GLTFLoader().loadAsync(modelUrl.href)
  const opponent = cloneSkeleton(model)
  return {
    opponent: mountActor(scene, opponent, animations, 'opponent'),
    wizard: mountActor(scene, model, animations, 'wizard'),
  }
}
