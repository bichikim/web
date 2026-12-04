/* eslint-disable no-magic-numbers -- The stage, lighting, and spell values are authored visual settings. */
import * as THREE from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone as cloneSkinnedModel} from 'three/addons/utils/SkeletonUtils.js'
import './theme.mjs'
import {createBattleCamera} from './battle-camera.mjs'
import {createEffects} from './effects.mjs'
import {createLandscape, landscapeFarPlane, loadLandscapeTextures} from './landscape.mjs'
import {slotNames, slotPosition, slotRadius, zoneDistance} from './layout.mjs'
import {createOpponent} from './opponent.mjs'
import {createScenarios} from './scenarios.mjs'
import {createReadout} from './readout.mjs'

const stage = document.querySelector('#stage')
const message = document.querySelector('#scene-message')
const replay = document.querySelector('#replay')
const timeline = document.querySelector('#timeline')
const durationLabel = document.querySelector('#duration')
const scenarioPicker = document.querySelector('#scenario')
const viewButtons = document.querySelectorAll('[data-view]')

const arenaCenter = new THREE.Vector3(0, 0, 0)
const wizardCenter = new THREE.Vector3(-zoneDistance, 0, 0)
const opponentCenter = new THREE.Vector3(zoneDistance, 0, 0)
const defaultReleaseTime = 1.69
export const modelUrl = new URL('../assets/characters/wizard.glb', import.meta.url)
const cameraViews = {
  arena: {center: arenaCenter, height: 7.65, offset: new THREE.Vector3(2, 7.8, 12), width: 22.4},
  back: {
    center: wizardCenter.clone().add(new THREE.Vector3(0.43, 0.91, 0)),
    height: 2.7,
    offset: new THREE.Vector3(-9.3, 2.15, 5.3),
    width: 3.08,
  },
  close: {
    center: wizardCenter.clone().add(new THREE.Vector3(0.58, 1.34, 0)),
    height: 1.82,
    offset: new THREE.Vector3(9.8, 0.87, -4.6),
    width: 2.3,
  },
}
const castingCameraViews = {
  ...cameraViews,
  back: {
    ...cameraViews.back,
    center: cameraViews.back.center.clone().add(new THREE.Vector3(0, 0.21, 0)),
  },
  close: {
    ...cameraViews.close,
    center: cameraViews.close.center.clone().add(new THREE.Vector3(0, 0.1, 0)),
    height: 2.11,
    width: 2.52,
  },
}

function ring(parent, at, [inner, outer], {color, segments = 48, scaleZ = 1}) {
  const material = new THREE.MeshBasicMaterial({color, side: THREE.DoubleSide})
  const stripe = new THREE.Mesh(new THREE.RingGeometry(inner, outer, segments), material)
  stripe.rotation.x = -Math.PI / 2
  stripe.scale.y = scaleZ
  stripe.position.copy(at)
  parent.add(stripe)
  return stripe
}

export function createArena(scene, flagstone) {
  const terrain = new THREE.Group()
  const platform = new THREE.Group()
  platform.scale.x = 1.52
  terrain.add(platform)
  scene.add(terrain)
  const brass = new THREE.MeshStandardMaterial({color: '#74573e', metalness: 0.4, roughness: 0.65})
  const floorMaterial = new THREE.MeshStandardMaterial({color: '#182731', roughness: 0.92})
  const surface = flagstone
    ? new THREE.MeshStandardMaterial({
        bumpMap: flagstone,
        bumpScale: 0.022,
        color: '#85959e',
        map: flagstone,
        roughness: 0.92,
      })
    : floorMaterial
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(7.35, 7.4, 0.26, 8), [
    floorMaterial,
    surface,
    floorMaterial,
  ])
  deck.rotation.y = Math.PI / 8
  deck.scale.z = 0.75
  deck.position.y = -0.13
  deck.receiveShadow = true
  platform.add(deck)
  const border = new THREE.Mesh(new THREE.CylinderGeometry(7.39, 7.35, 0.048, 8), brass)
  border.rotation.y = deck.rotation.y
  border.scale.z = deck.scale.z
  border.position.y = -0.26
  platform.add(border)

  for (const [height, radii, color] of [
    [0.009, [7.04, 7.066], '#5c5248'],
    [0.01, [6.55, 6.568], '#324752'],
  ]) {
    const stripe = ring(platform, new THREE.Vector3(0, height, 0), radii, {
      color,
      scaleZ: 0.75,
      segments: 8,
    })
    stripe.rotation.z = Math.PI / 8
  }
  const crossingLines = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.012, -4.2),
      new THREE.Vector3(0, 0.012, 4.2),
      new THREE.Vector3(-6, 0.012, 0),
      new THREE.Vector3(6, 0.012, 0),
    ]),
    new THREE.LineBasicMaterial({color: '#3c5056'}),
  )
  platform.add(crossingLines)

  const tileGeometry = new THREE.CylinderGeometry(slotRadius, slotRadius + 0.055, 0.045, 8)
  for (const zone of [
    {base: '#2c474d', center: wizardCenter, edge: '#73b5a9', faint: '#3c6567', side: 'wizard'},
    {base: '#463a3b', center: opponentCenter, edge: '#c08d62', faint: '#775748', side: 'opponent'},
  ]) {
    ring(terrain, zone.center.clone().setY(0.013), [2.65, 2.666], {color: zone.faint, segments: 64})
    slotNames.forEach((slot) => {
      const isCenter = slot === 'center'
      const [x, z] = slotPosition(zone.side, slot)
      const location = new THREE.Vector3(x, 0.012, z)
      const tile = new THREE.Mesh(
        tileGeometry,
        new THREE.MeshStandardMaterial({color: zone.base, roughness: 0.85}),
      )
      tile.position.copy(location)
      tile.rotation.y = Math.PI / 8
      tile.receiveShadow = true
      terrain.add(tile)
      ring(terrain, location.clone().setY(0.041), [slotRadius * 0.82, slotRadius * 0.859], {
        color: isCenter ? zone.edge : zone.faint,
      })
      if (!isCenter) {
        ring(terrain, location.clone().setY(0.042), [0.105, 0.12], {color: zone.edge, segments: 4})
      }
    })
  }

  const compass = new THREE.Vector3(0, 0.015, 0)
  ring(terrain, compass, [0.57, 0.59], {color: '#77634f', segments: 4})
  ring(terrain, compass, [0.36, 0.38], {color: '#77634f', segments: 4}).rotation.z = Math.PI / 4
}

export function setCamera(view, camera, width, height) {
  const aspect = width / height
  const {center, height: minimumHeight, offset, width: minimumWidth} = view
  const frameHeight = Math.max(minimumHeight, minimumWidth / aspect)
  camera.position.copy(center).add(offset)
  camera.lookAt(center)
  camera.top = frameHeight / 2
  camera.bottom = -camera.top
  camera.right = (frameHeight * aspect) / 2
  camera.left = -camera.right
  camera.updateProjectionMatrix()
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    canvas,
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.24
  return renderer
}

export function createScene(renderer, textures) {
  const scene = new THREE.Scene()
  createLandscape(scene, textures)
  const room = new RoomEnvironment()
  const reflections = new THREE.PMREMGenerator(renderer)
  scene.environment = reflections.fromScene(room, 0.04).texture
  scene.environmentIntensity = 0.65
  room.dispose()
  reflections.dispose()
  scene.add(new THREE.HemisphereLight('#ecedff', '#83798f', 1.55))
  const key = new THREE.DirectionalLight('#ffe6cb', 3.1)
  key.position.set(4.8, 7, 4)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, {bottom: -7, far: 25, left: -8, near: 0.5, right: 8, top: 7})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias = 0.027
  scene.add(key)
  const rim = new THREE.DirectionalLight('#a2b7ff', 1.65)
  rim.position.set(-6, 4.5, -5)
  scene.add(rim)
  return scene
}

function prepareMotion(mixer, clip, focus, release) {
  const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  mixer.setTime(release)
  const origin = focus.getWorldPosition(new THREE.Vector3())
  action.stop()
  return {action, duration: clip.duration, origin}
}

function animateWizard(mixer, focus, motions) {
  const tip = new THREE.Vector3()
  let active
  return (scenario, time) => {
    const motion = motions[scenario.motion ?? scenario.castType ?? 'instant']
    if (motion !== active) {
      active?.action.stop()
      motion.action.reset().play()
      active = motion
    }
    const sample =
      scenario.cancel && time > scenario.cancel
        ? Math.max(0, scenario.cancel - (time - scenario.cancel) * 2.6)
        : Math.min(time, motion.duration)
    motion.action.paused = false
    mixer.setTime(sample)
    return {
      origin: motion.origin,
      tip: focus.getWorldPosition(tip),
    }
  }
}

function placeCaster(scene, model, center, {name, yaw}) {
  model.name = name
  model.position.copy(center).setY(0.03)
  model.rotation.y = yaw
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
}

async function loadDuelists(scene) {
  const gltf = await new GLTFLoader().loadAsync(modelUrl.href)
  const wizard = gltf.scene
  const instant = gltf.animations.find(({name}) => name === 'Staff Cast')
  const casting = gltf.animations.find(({name}) => name === 'Staff Channel')
  const meteor = gltf.animations.find(({name}) => name === 'Staff Meteor')
  const hit = gltf.animations.find(({name}) => name === 'Staff Hit')
  const focus = wizard.getObjectByName('StaffFocus')
  if (!instant || !casting || !meteor || !hit || !focus) {
    throw new Error('시전 클립이나 지팡이 부착점을 읽을 수 없습니다.')
  }
  const {
    castingChargeSeconds,
    castingHoldSeconds,
    castingReleaseSeconds,
    meteorChargeSeconds,
    meteorHoldSeconds,
    meteorReleaseSeconds,
    releaseSeconds = defaultReleaseTime,
  } = focus.userData
  const timing = {
    casting: {
      chargeStart: castingChargeSeconds,
      hold: castingHoldSeconds,
      release: castingReleaseSeconds,
    },
    instant: {release: releaseSeconds},
    meteor: {
      chargeStart: meteorChargeSeconds,
      hold: meteorHoldSeconds,
      release: meteorReleaseSeconds,
    },
  }

  const opponent = cloneSkinnedModel(wizard)
  placeCaster(scene, wizard, wizardCenter, {name: 'PlayerWizard', yaw: Math.PI / 2})
  placeCaster(scene, opponent, opponentCenter, {name: 'OpponentWizard', yaw: -Math.PI / 2})

  const mixer = new THREE.AnimationMixer(wizard)
  const motions = {
    casting: prepareMotion(mixer, casting, focus, timing.casting.release),
    instant: prepareMotion(mixer, instant, focus, timing.instant.release),
    meteor: prepareMotion(mixer, meteor, focus, timing.meteor.release),
  }
  return {
    showOpponentHit: createOpponent(opponent, hit),
    wizard: {poseAt: animateWizard(mixer, focus, motions), timing},
  }
}

function attachPlayback({renderer, scene, wizard, spellAtTime}) {
  const scenarios = createScenarios(wizard.timing)
  const readout = createReadout()
  const battle = createBattleCamera(wizardCenter, renderer.domElement)
  const overview = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, landscapeFarPlane)
  const clock = new THREE.Timer()
  clock.connect(document)
  let playing = false
  let playhead = 0
  let view = 'battle'
  let {camera} = battle
  let scenario = scenarios[scenarioPicker.value]

  function render() {
    camera.updateMatrixWorld()
    const pose = wizard.poseAt(scenario, playhead)
    const cells = spellAtTime(scenario, playhead, {camera, ...pose})
    readout(scenario, playhead, cells, camera)
    renderer.render(scene, camera)
  }

  function seek(time) {
    playhead = THREE.MathUtils.clamp(time, 0, scenario.duration)
    timeline.value = playhead
    durationLabel.textContent = `${playhead.toFixed(2)} / ${scenario.duration.toFixed(2)}초`
    render()
  }

  function resize() {
    const {clientWidth, clientHeight} = stage
    if (clientWidth && clientHeight) {
      renderer.setSize(clientWidth, clientHeight, false)
      battle.controls.enabled = view === 'battle'
      renderer.domElement.dataset.orbit = String(battle.controls.enabled)
      if (battle.controls.enabled) {
        camera = battle.frame(clientWidth, clientHeight)
      } else {
        camera = overview
        const views = scenario.castType === 'casting' ? castingCameraViews : cameraViews
        setCamera(views[view], camera, clientWidth, clientHeight)
      }
      render()
    }
  }
  battle.controls.addEventListener('change', render)

  function stop() {
    playing = false
    renderer.setAnimationLoop(null)
    replay.textContent = '시전 재생'
  }

  replay.addEventListener('click', () => {
    if (playing) {
      stop()
      return
    }
    seek(0)
    playing = true
    replay.textContent = '재생 멈춤'
    clock.reset()
    renderer.setAnimationLoop((time) => {
      clock.update(time)
      seek(playhead + clock.getDelta())
      if (playhead >= scenario.duration) {
        stop()
      }
    })
  })

  timeline.addEventListener('input', () => {
    stop()
    seek(timeline.valueAsNumber)
  })
  scenarioPicker.addEventListener('change', () => {
    stop()
    scenario = scenarios[scenarioPicker.value]
    timeline.max = scenario.duration
    seek(0)
    resize()
  })
  viewButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const {view: nextView} = button.dataset
      view = nextView
      viewButtons.forEach((item) => item.setAttribute('aria-pressed', String(item === button)))
      resize()
    })
  })
  timeline.max = scenario.duration
  timeline.disabled = false
  scenarioPicker.disabled = false
  replay.disabled = false
  message.hidden = true
  new ResizeObserver(resize).observe(stage)
  seek(0)
  resize()
}

async function start() {
  const renderer = createRenderer(document.querySelector('#arena'))
  const textures = await loadLandscapeTextures(renderer)
  const scene = createScene(renderer, textures)
  createArena(scene, textures.flagstone)
  const {showOpponentHit, wizard} = await loadDuelists(scene)
  const spellAtTime = createEffects(scene, showOpponentHit)
  attachPlayback({renderer, scene, spellAtTime, wizard})
}

if (scenarioPicker) {
  start().catch((error) => {
    message.textContent = '전장을 열 수 없습니다.'
    console.error(error)
  })
}
