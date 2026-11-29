import {
  createPlayer,
  flushPlayerInputs,
  getPlayerBufferingInfo,
  parseDocumentBlob,
  parseDocumentValue,
  type Player,
  type PlayerViewCamera,
  type PreparedPuppetDocument,
  preparePuppetDocument,
  type PuppetDocument,
} from '@winter-love/puppet/player'
import {samplingDocument} from '../../../skills/poffo-authoring/scripts/sampling-document.mjs'
import {locate} from '../../legs/surface/material.mjs'
import {crops, guideIds, settings} from './configuration'
import type {Control, Model, Role, Values} from './types'
import type {ComparisonRuntime} from './runtime-options'

interface Location {
  readonly triangle: number[]
  readonly weights: number[]
}
interface Site {
  readonly grid?: number[]
  readonly location: Location
}
export interface Probe {
  readonly id: string
  readonly points: ReadonlyArray<{readonly grid?: number[]; readonly uv: [number, number]}>
}
interface Prepared {
  readonly prepared: PreparedPuppetDocument
  readonly guideDocument: PuppetDocument
}
export interface Entry extends Prepared {
  readonly fileSha256: string
  frames: number
  readonly label: string
  readonly raw: PuppetDocument
  readonly role: Role
  readonly surface: HTMLCanvasElement
  readonly player: Player
  readonly guides: ReadonlyArray<{readonly id: string; readonly sites: readonly Site[]}>
  camera?: PlayerViewCamera
}
export interface ComparisonModel {
  readonly entry: Entry
  readonly model: Model
}

interface LoadModelOptions {
  /** Repository document URL resolved against the comparison page. */
  readonly url: string
  /** Source mapping or dev input mapping. */
  readonly role: Role
  /** Heading identifying this model. */
  readonly label: string
  /** CPU material locations to show when guides are enabled. */
  readonly probes: readonly Probe[]
  /** Canonical parameter mapping shared with the controller. */
  readonly controls: readonly Control[]
  /** Requested numerical and graphics runtime shared by every comparison model. */
  readonly runtime: ComparisonRuntime
  /** Notifies the controller after the SDK displays a frame. */
  readonly onRender: () => void
}
function createGuides(raw: PuppetDocument, probes: readonly Probe[]): Entry['guides'] {
  return probes.map((probe) => {
    const part = raw.parts.find((part) => part.id === probe.id)
    if (part === undefined) {
      return {id: probe.id, sites: []}
    }
    return {
      id: probe.id,
      sites: probe.points.flatMap((point) => {
        try {
          return [{grid: point.grid, location: locate(part.mesh.uvs, part.mesh.indices, point.uv)}]
        } catch {
          return []
        }
      }),
    }
  })
}

/** Owns one immutable input and its two physics preparations for the page lifetime. */
export const loadModel = async (options: LoadModelOptions): Promise<ComparisonModel> => {
  const {url, role, label, probes, controls, onRender} = options
  const response = await fetch(url)
  if (!response.ok) {
    throw Error(`Cannot read ${label}: HTTP ${response.status}`)
  }
  const blob = await response.blob()
  const hexRadix = 16
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))
  const fileSha256 = Array.from(hash, (value) => value.toString(hexRadix).padStart(2, '0')).join('')
  const parsed = await parseDocumentBlob({source: blob})
  if (!parsed.ok) {
    throw Error(`Cannot read ${label}`)
  }
  const raw = parsed.document
  const preparations = new Map<boolean, Promise<Prepared>>()
  async function createPrepared(enabled: boolean): Promise<Prepared> {
    const parsed = parseDocumentValue({
      ...raw,
      breath: [],
      look: [],
      motions: [],
      physics: enabled ? raw.physics : undefined,
    })
    if (!parsed.ok) {
      throw Error('Cannot prepare comparison document')
    }
    const result = await preparePuppetDocument({document: parsed.document})
    if (!result.ok) {
      throw Error('Cannot prepare comparison document')
    }
    return {
      guideDocument: samplingDocument(result.document, [
        ...new Set(Object.values(guideIds).flatMap((ids) => ids[role])),
      ]),
      prepared: result.document,
    }
  }
  function prepare(enabled: boolean): Promise<Prepared> {
    const cached = preparations.get(enabled)
    if (cached !== undefined) {
      return cached
    }
    const task = createPrepared(enabled).catch((cause: unknown) => {
      preparations.delete(enabled)
      throw cause
    })
    preparations.set(enabled, task)
    return task
  }
  const initial = await prepare(false)
  const surface = document.createElement('canvas')
  let frames = 0
  const player = await createPlayer({
    buffering: true,
    canvas: surface,
    document: initial.prepared,
    fit: 'contain',
    framing: 'viewport',
    onAfterRender() {
      frames += 1
      onRender()
    },
    physicsPreview: false,
    randomSeed: 1,
    ...options.runtime,
    resolution: settings.resolution,
  })
  player.pause()
  player.setEyeBlink(false)
  player.setBreath(false)
  const entry: Entry = {
    ...initial,
    fileSha256,
    get frames() {
      return frames
    },
    guides: createGuides(raw, probes),
    label,
    player,
    raw,
    role,
    surface,
  }
  return {
    entry,
    model: {
      apply(values, view) {
        const crop = crops[view][role]
        const camera = {
          x: crop.x,
          y: crop.y,
          zoom: Math.min(
            entry.prepared.viewport.width / crop.width,
            entry.prepared.viewport.height / crop.height,
          ),
        }
        if (
          entry.camera === undefined ||
          entry.camera.x !== camera.x ||
          entry.camera.y !== camera.y ||
          entry.camera.zoom !== camera.zoom
        ) {
          entry.camera = camera
          player.setViewCamera(camera)
        }
        const source: Values =
          role === 'source'
            ? Object.fromEntries(
                controls.map((control) => [
                  control.source,
                  (values[control.target] ?? control.parameter.defaultValue) * control.scale +
                    control.offset,
                ]),
              )
            : values
        player.setParameterValues(role === 'source' ? source : values)
      },
      flush: async () =>
        (await flushPlayerInputs(player)) === 'applied' ? 'applied' : 'superseded',
      frames: () => frames,
      async preparePhysics(enabled) {
        const prepared = await prepare(enabled)
        return () => {
          Object.assign(entry, prepared)
          player.updateDocument(entry.prepared)
          player.setEyeBlink(false)
          player.setBreath(false)
          player.setPhysicsPreview(enabled)
          player.resetPhysics()
          if (enabled) {
            player.resume()
          } else {
            player.pause()
          }
        }
      },
      values: () => player.getParameterValues(),
    },
  }
}

export const buffering = (entries: readonly Entry[]) =>
  entries.map((entry) => getPlayerBufferingInfo(entry.player))
