/* eslint-disable no-magic-numbers -- Timings and dimensions are visual settings. */
import * as THREE from 'three'
import {createArena, createRenderer, createScene, setCamera} from '../arena.mjs'
import {createBattleCamera} from '../battle-camera.mjs'
import {landscapeFarPlane, loadLandscapeTextures} from '../landscape.mjs'
import {zoneDistance} from '../layout.mjs'
import {meteorMaterial} from '../meteor-material.mjs'
import {
  clamp,
  makeGlowTexture,
  makeMesh,
  particles,
  placeGlow,
  pulse,
  ribbon,
  sprite,
} from '../primitives.mjs'
import {loadActors} from './actors.mjs'
import {clipFor, createDirector, describeShot, IMPACT_AT, RELEASE_AT} from './director.mjs'
import {createField, manaColors, pointAt} from './field.mjs'

const sides = ['wizard', 'opponent']
const up = new THREE.Vector3(0, 1, 0)

function createFlight(scene, texture, type) {
  const root = new THREE.Group()
  scene.add(root)
  const meteor = type === 'meteor'
  const bolt = type !== 'water-ball' && !meteor
  const geometry = meteor
    ? new THREE.IcosahedronGeometry(1, 2)
    : bolt
      ? new THREE.ConeGeometry(0.12, 0.56, 7).translate(0, -0.28, 0)
      : new THREE.SphereGeometry(0.23, 24, 12)
  const mesh = makeMesh(
    root,
    geometry,
    meteor ? meteorMaterial : new THREE.MeshBasicMaterial({color: '#fff3d7', toneMapped: false}),
  )
  const trail = ribbon(root, 12)
  const lineGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(1, 0, 0),
  ])
  const dash = new THREE.Line(
    lineGeometry,
    new THREE.LineDashedMaterial({
      dashSize: 0.15,
      depthWrite: false,
      gapSize: 0.14,
      opacity: 0.64,
      toneMapped: false,
      transparent: true,
    }),
  )
  dash.frustumCulled = false
  root.add(dash)
  const glow = sprite(root, texture)
  const delta = new THREE.Vector3()
  const dot = new THREE.Vector3()

  return {
    dispose() {
      scene.remove(root)
      root.traverse((child) => {
        child.geometry?.dispose()
        if (child.material && child.material !== meteorMaterial) {
          child.material.dispose()
        }
      })
    },
    draw(camera, path, {progress, dash: showDash, cast}) {
      const p = clamp(progress)
      const point = path(p)
      const color = manaColors[cast.element]
      delta.subVectors(path(Math.min(p + 0.009, 1)), path(Math.max(0, p - 0.009))).normalize()
      mesh.position.copy(point)
      mesh.visible = true
      if (meteor) {
        mesh.scale.setScalar({huge: 0.81, large: 0.51, medium: 0.38, small: 0.24}[cast.size])
        mesh.rotation.set(p * 2.5, p * 1.8, p)
      } else {
        mesh.quaternion.setFromUnitVectors(up, delta)
        mesh.material.color.set(type === 'fire-bolt' ? '#ffdfa6' : color)
      }
      dot.copy(point).addScaledVector(delta, bolt ? -0.24 : 0)
      placeGlow(glow, dot, {color, opacity: bolt ? 0.61 : 0.9, size: meteor ? 1.85 : 0.62})
      const points = Array.from({length: 13}, (_, index) =>
        path(clamp(p - 0.13 + index / 92)).addScaledVector(delta, bolt ? -0.2 : 0),
      )
      trail(camera, points, {color, opacity: 0.82, taper: 0.04, width: meteor ? 0.18 : 0.065})
      dash.visible = showDash
      if (showDash) {
        const to = path(1)
        const {position} = lineGeometry.attributes
        position.setXYZ(0, ...point.toArray())
        position.setXYZ(1, ...to.toArray())
        position.needsUpdate = true
        dash.computeLineDistances()
        dash.material.color.set(color)
      }
    },
  }
}

function pathFor(cast, actors, state, spread) {
  const meteor = cast.id === 'meteor'
  const ground = pointAt(cast.target, meteor ? 0.19 : 1.12)
  if (cast.unit?.startsWith('unit-') && !meteor) {
    ground.y = state.summons.some(({id, airborne}) => id === cast.unit && airborne) ? 2.2 : 0.62
  }
  const from = meteor
    ? ground
        .clone()
        .add(
          new THREE.Vector3(
            cast.direction === 'overhead' ? 0 : cast.target.side === 'opponent' ? -3.8 : 3.8,
            5.4,
            cast.direction === 'overhead' ? 0 : -1.9,
          ),
        )
    : actors[cast.source].origins[clipFor(cast)].clone()
  if (!meteor && state.fighters[cast.source].airborne > 0) {
    from.y += 0.36
  }
  const lateral = new THREE.Vector3(from.z - ground.z, 0, ground.x - from.x).normalize()
  if (lateral.lengthSq() === 0) {
    lateral.set(0, 0, 1)
  }
  return (fraction) => {
    const point = from.clone().lerp(ground, meteor ? fraction ** 1.4 : fraction)
    point.addScaledVector(lateral, Math.sin(fraction * Math.PI) * spread)
    if (cast.id === 'water-ball') {
      point.y += Math.sin(fraction * Math.PI) * 0.23
    }
    return point
  }
}

function flightSpacing(flights) {
  const lanes = new Map()
  flights.forEach(({cast}, uid) => {
    const {side, position} = cast.target
    const key = [cast.source, side, position, cast.unit].join(':')
    const group = lanes.get(key) ?? []
    group.push(uid)
    lanes.set(key, group)
  })
  return new Map(
    [...lanes.values()].flatMap((group) =>
      group.map((uid, index) => [uid, (index - (group.length - 1) / 2) * 0.34]),
    ),
  )
}

function impactCues(events) {
  const impact = events.find((item) => item.kind === 'impact' && item.target)
  const defense = events.find((item) => item.kind === 'guard' && item.target)
  const canceled = events.find((item) => item.motion === 'cancel')
  const lightning = events.find(
    (item) => item.motion === 'release' && item.cast?.advanced === 'lightning',
  )
  return {canceled, defense, impact, lightning}
}

function eventEffects(scene, texture) {
  const flash = sprite(scene, texture)
  const burst = particles(scene, 44)
  const wave = pulse(scene)
  const guard = pulse(scene)
  const arc = ribbon(scene, 14)
  return (camera, packet, time, actors) => {
    const {impact, defense, canceled, lightning} = impactCues(packet?.events ?? [])
    const impactAge = impact ? time - IMPACT_AT : -1
    const color = manaColors[impact?.cast?.element ?? 'fire']
    const base = impact ? pointAt(impact.target) : new THREE.Vector3()
    const at = impact?.cast?.id === 'meteor' ? base : base.clone().setY(1)
    placeGlow(flash, at, {
      color,
      opacity: impactAge >= 0 ? Math.max(0, 0.92 - impactAge * 5.2) : 0,
      size: 1.55,
    })
    burst(at, {age: impactAge, color, extent: 1.5, length: 0.32, size: 0.05})
    wave(base, {color, size: 1.5, time: impactAge * 3.6})
    guard(defense ? pointAt(defense.target, 0.85) : base, {
      axis: new THREE.Vector3(1, 0, 0),
      color: '#85e9ff',
      size: 0.84,
      time: defense ? (time - 0.28) * 2.2 : -1,
    })
    const energy = canceled ?? lightning
    if (!energy?.cast || time < 0.36 || time > 0.8) {
      arc(camera, [], {color: '#c1dbff', opacity: 0, width: 0.06})
    } else {
      const {source, target} = energy.cast
      const from = actors[source].origins[clipFor(energy.cast)]
      const to = pointAt(target, 1.1)
      const points = Array.from({length: 15}, (_, index) => {
        const t = index / 14
        const point = from.clone().lerp(to, t)
        point.y += Math.sin(index * 2.7 + time * 39) * Math.sin(t * Math.PI) * 0.33
        point.z += Math.sin(index * 1.68 - time * 43) * 0.18
        return point
      })
      arc(camera, points, {color: canceled ? '#91ecd8' : '#c1b4ff', opacity: 0.85, width: 0.09})
    }
  }
}

function actorCues(current, transition, side) {
  const events = transition?.events ?? []
  const source = transition?.before ?? current
  const launched = events.find((event) => event.kind === 'launch' && event.cast?.source === side)
  const castEvent = events.find((event) => event.motion && event.cast?.source === side)
  const hit = events.find(
    (event) => event.kind === 'impact' && event.amount > 0 && event.side === side,
  )
  const cast =
    castEvent?.cast ?? launched?.cast ?? source.casting.find((entry) => entry.source === side)
  return {cast, castEvent, hit, launched}
}

function releasePose(actor, clip, held, progress) {
  const {hold, release} = actor.timings[clip]
  if (progress < RELEASE_AT) {
    return {
      charge: Math.min(1, (held ? 0.82 : 0) + progress * 3.8),
      sample: THREE.MathUtils.lerp(held ? hold : 0, release, progress / RELEASE_AT),
    }
  }
  return {
    charge: 0,
    sample: THREE.MathUtils.lerp(
      release,
      actor.durations[clip],
      (progress - RELEASE_AT) / (1 - RELEASE_AT),
    ),
  }
}

function presentActors(actors, texture, scene) {
  const focusLights = Object.fromEntries(sides.map((side) => [side, sprite(scene, texture)]))
  return (current, transition, t) => {
    for (const side of sides) {
      const actor = actors[side]
      const {cast, castEvent, hit, launched} = actorCues(current, transition, side)
      const clip = cast ? clipFor(cast) : 'instant'
      let active = clip
      let sample = cast?.precision === 'casting' ? actor.timings[clip].hold : 0
      let charge = cast?.precision === 'casting' ? 0.82 : 0
      if (hit && t >= IMPACT_AT) {
        active = 'hit'
        sample = ((t - IMPACT_AT) / (1 - IMPACT_AT)) * actor.durations.hit * 0.83
        charge = 0
      } else if (castEvent?.motion === 'channel') {
        sample *= clamp(t / 0.73)
      } else if (castEvent?.motion === 'cancel') {
        sample *= 1 - clamp((t - 0.35) * 2.2)
        charge *= 1 - clamp((t - 0.35) * 5.5)
      } else if (launched || castEvent?.motion === 'release') {
        const release = releasePose(actor, clip, castEvent?.motion === 'release', t)
        ;({charge, sample} = release)
      }
      const tip = actor.pose(active, sample, current.fighters[side].airborne > 0)
      placeGlow(focusLights[side], tip, {
        color: manaColors[cast?.element ?? 'mana'],
        opacity: charge,
        size: 0.85,
      })
    }
  }
}

function visibleFlights(packet, duel, ratio) {
  const current = new Map()
  if (packet) {
    for (const cast of packet.before.flying) {
      const redirected =
        packet.events.find((event) => event.kind === 'impact' && event.cast?.uid === cast.uid)
          ?.cast ?? cast
      if (ratio < IMPACT_AT) {
        current.set(cast.uid, {
          cast: redirected,
          dash: false,
          progress: 0.43 + (0.57 * ratio) / IMPACT_AT,
        })
      }
    }
    for (const {kind, cast} of packet.events) {
      if (kind === 'launch' && cast?.projectile && ratio >= RELEASE_AT && ratio < IMPACT_AT) {
        const active = duel.flying.some((spell) => spell.uid === cast.uid)
        current.set(cast.uid, {
          cast,
          dash: false,
          progress: ((active ? 0.43 : 1) * (ratio - RELEASE_AT)) / (IMPACT_AT - RELEASE_AT),
        })
      }
    }
  }
  if (!packet || ratio >= IMPACT_AT) {
    for (const cast of duel.flying) {
      current.set(cast.uid, {cast, dash: true, progress: 0.43})
    }
  }
  return current
}

export async function createDuelStage(canvas, initial) {
  const renderer = createRenderer(canvas)
  const textures = await loadLandscapeTextures(renderer)
  const scene = createScene(renderer, textures)
  createArena(scene, textures.flagstone)
  const actors = await loadActors(scene)
  const battle = createBattleCamera(new THREE.Vector3(-zoneDistance, 0, 0), canvas)
  const overview = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, landscapeFarPlane)
  const texture = makeGlowTexture()
  const field = createField(scene)
  const director = createDirector()
  const animateImpact = eventEffects(scene, texture)
  const characters = presentActors(actors, texture, scene)
  const flights = new Map()
  let duel = initial
  let packet = null
  let view = 'battle'
  let perspective = 'wizard'
  let cinema = !globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
  let ratio = 0
  let settled

  function render() {
    const base = view === 'arena' ? overview : battle.camera
    const shot = packet ? describeShot(packet) : null
    const camera =
      view === 'battle'
        ? director(base, battle.controls.target, shot, {enabled: cinema, ratio, side: perspective})
        : base
    const display = packet && ratio < IMPACT_AT ? packet.before : duel
    characters(display, packet, ratio)
    field(display, ratio)
    animateImpact(camera, packet, ratio, actors)
    const current = visibleFlights(packet, duel, ratio)
    const spacing = flightSpacing(current)
    flights.forEach((visual, uid) => {
      if (!current.has(uid)) {
        visual.dispose()
        flights.delete(uid)
      }
    })
    current.forEach(({cast, dash, progress}, uid) => {
      let visual = flights.get(uid)
      if (!visual) {
        visual = createFlight(scene, texture, cast.id)
        flights.set(uid, visual)
      }
      visual.draw(camera, pathFor(cast, actors, display, spacing.get(uid) ?? 0), {
        cast,
        dash,
        progress,
      })
    })
    renderer.render(scene, camera)
  }

  function resize() {
    const parent = canvas.parentElement
    const width = parent?.clientWidth ?? 0
    const height = parent?.clientHeight ?? 0
    if (width && height) {
      renderer.setSize(width, height, false)
      battle.frame(width, height)
      setCamera(
        {
          center: new THREE.Vector3(),
          height: 7.65,
          offset: new THREE.Vector3(2, 7.8, 12),
          width: 22.4,
        },
        overview,
        width,
        height,
      )
      render()
    }
  }
  const pauseWhenHidden = () => {
    if (document.hidden && packet) {
      complete()
    }
  }
  document.addEventListener('visibilitychange', pauseWhenHidden)
  const observer = new ResizeObserver(resize)
  observer.observe(canvas.parentElement)
  battle.controls.addEventListener('change', render)
  resize()

  function complete() {
    renderer.setAnimationLoop(null)
    packet = null
    ratio = 0
    render()
    settled?.()
    settled = undefined
  }

  return {
    dispose() {
      renderer.setAnimationLoop(null)
      settled?.()
      observer.disconnect()
      document.removeEventListener('visibilitychange', pauseWhenHidden)
      battle.controls.dispose()
      renderer.dispose()
    },
    play(next) {
      settled?.()
      if (document.hidden) {
        duel = next.after
        complete()
        return Promise.resolve()
      }
      packet = next
      duel = next.after
      ratio = 0
      const shot = describeShot(next)
      const duration = shot.casts.size || shot.hits.size ? (cinema ? 1670 : 1150) : 360
      let beginning
      return new Promise((resolve) => {
        settled = resolve
        renderer.setAnimationLoop((now) => {
          beginning ??= now
          ratio = clamp((now - beginning) / duration)
          if (ratio < 1) {
            render()
          } else {
            complete()
          }
        })
      })
    },
    reset(next) {
      duel = next
      complete()
    },
    setCamera(next) {
      view = next
      battle.controls.enabled = view === 'battle'
      render()
    },
    setCinema(next) {
      cinema = next
    },
    setPerspective(side) {
      perspective = side
      battle.focus(new THREE.Vector3(side === 'wizard' ? -zoneDistance : zoneDistance, 0, 0))
    },
  }
}
