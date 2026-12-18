import {invoke, isTauri} from '@tauri-apps/api/core'
import type {UsePoffoPlayerProps} from '@winter-love/poffo-player'
import {
  createCoordinateReceiver,
  createNativePlayer,
  decodePlayback,
  decodeWorkerResponse,
  encodePacket,
  encodeWorkerValue,
  type NativePlayerBackend,
  type NativePlayerSurface,
  type NativePlayerTarget,
} from '@winter-love/puppet/native'
import {stageAndroidPacket} from './stage-android-packet'
import {followAndroidBackdrop} from './follow-android-backdrop'
import {backdropMotion, findBackground} from '../appearance'

const encoder = new TextEncoder()
const CHANNEL_MAXIMUM = 255
const BASE64_CHUNK_BYTES = 8192
const MILLISECONDS_PER_SECOND = 1000
const OBSERVATIONS_PER_SECOND = 30
const OBSERVATION_INTERVAL_MS = MILLISECONDS_PER_SECOND / OBSERVATIONS_PER_SECOND
const DEFAULT_FRAME_RATE = 60
const MULTISAMPLE_COUNT = 4

type BackingSize = Pick<NativePlayerTarget, 'width' | 'height'>
type SurfacePlacement = ReturnType<typeof placementOf>

const readBackdrop = (canvas: HTMLCanvasElement) => {
  const style = getComputedStyle(canvas)
  const channels = (name: string) => style.getPropertyValue(name).trim().split(/\s+/u).map(Number)
  const background = channels('--stage-bg')
  const glow = channels('--stage-glow')
  const opacity = Number(style.getPropertyValue('--stage-glow-opacity'))
  return {
    backdrop: [
      [...background.map((value) => value / CHANNEL_MAXIMUM), 1],
      [...glow.map((value) => value / CHANNEL_MAXIMUM), opacity],
    ],
    background,
    dark: style.colorScheme === 'dark',
  }
}

const followStageColors = (
  id: number,
  canvas: HTMLCanvasElement,
  initial: ReturnType<typeof readBackdrop>,
) => {
  let previous = JSON.stringify(initial)
  let updates = Promise.resolve()
  let closed = false
  const refresh = () => {
    const colors = readBackdrop(canvas)
    const signature = JSON.stringify(colors)
    if (signature !== previous) {
      previous = signature
      updates = updates
        .then(() =>
          closed ? undefined : invoke<void>('puppet_android_stage_colors', {id, ...colors}),
        )
        .catch((cause: unknown) => {
          if (!closed) {
            previous = ''
            console.warn('Cannot update the Android stage colors', cause)
          }
        })
    }
  }
  const observer = new MutationObserver(refresh)
  observer.observe(document.documentElement, {attributeFilter: ['data-companion-theme']})
  refresh()
  return () => {
    closed = true
    observer.disconnect()
  }
}

const readTexture = async (source: string | Blob) => {
  if (typeof source !== 'string') {
    return new Uint8Array(await source.arrayBuffer())
  }
  const separator = source.indexOf(',')
  if (source.startsWith('data:') && source.slice(0, separator).endsWith(';base64')) {
    const payload = source.slice(separator + 1)
    return typeof Uint8Array.fromBase64 === 'function'
      ? Uint8Array.fromBase64(payload)
      : Uint8Array.from(atob(payload), (character) => character.charCodeAt(0))
  }
  const response = await fetch(source)
  if (!response.ok) {
    throw new Error('Cannot load the Android Puppet texture')
  }
  return new Uint8Array(await response.arrayBuffer())
}

const placementOf = (canvas: HTMLCanvasElement, size: BackingSize) => {
  const {height, left, top, width} = canvas.getBoundingClientRect()
  const ratio = globalThis.devicePixelRatio || 1
  return {
    backing: [size.width, size.height] as const,
    height: Math.max(1, Math.round(height * ratio)),
    left: Math.round(left * ratio),
    top: Math.round(top * ratio),
    width: Math.max(1, Math.round(width * ratio)),
  }
}

const closeSurface = (id: number) => invoke<void>('puppet_android_close', {id})

const sendPacket = async <Result>(
  command: string,
  metadata: {readonly id: number; readonly [field: string]: unknown},
  attachments: readonly ArrayBufferView[],
  signal?: AbortSignal,
) => {
  const packet = encodePacket(metadata, attachments)
  if (signal !== undefined) {
    const staged = await stageAndroidPacket(metadata.id, packet, signal)
    if (staged !== undefined) {
      return invoke<Result>(command, {staged: {id: metadata.id, token: staged}})
    }
  }
  const bytes = new Uint8Array(packet)
  if (typeof bytes.toBase64 === 'function') {
    return invoke<Result>(command, {packet: bytes.toBase64()})
  }
  const parts: string[] = []
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_BYTES) {
    parts.push(String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK_BYTES)))
  }
  return invoke<Result>(command, {packet: btoa(parts.join(''))})
}

const followStageBackground = (id: number, canvas: HTMLCanvasElement) => {
  const stage = canvas.closest('main')
  if (stage === null) {
    return () => undefined
  }
  let selected: string | undefined
  let closed = false
  let updates = Promise.resolve()
  const refresh = () => {
    const {positionX, source} = findBackground(stage.dataset.stageBackground)
    if (source === selected) {
      return
    }
    selected = source
    updates = updates
      .then(async () => {
        if (closed || selected !== source) {
          return
        }
        const bytes = await readTexture(source)
        if (!closed && selected === source) {
          await sendPacket<void>('puppet_android_stage_picture', {id, positionX}, [bytes])
        }
      })
      .catch((cause: unknown) => {
        if (!closed) {
          console.warn('Cannot update the Android stage background', cause)
        }
      })
  }
  const observer = new MutationObserver(refresh)
  observer.observe(stage, {
    attributeFilter: ['data-stage-background'],
  })
  refresh()
  return () => {
    closed = true
    observer.disconnect()
  }
}

type PlaybackPacket = Parameters<NativePlayerSurface['playback']>[0]

const usesNativeClock = (
  frame: Extract<PlaybackPacket, {kind: 'produce'}>['request'] | undefined,
) =>
  frame !== undefined &&
  (frame.input === undefined ||
    (frame.running === true && 'kind' in frame.input && frame.input.kind === 'live-controls'))

const playbackBytes = async (message: PlaybackPacket) => {
  if (message.kind === 'initialize-section') {
    return new Uint8Array(await message.runtimeSection.arrayBuffer())
  }
  const snapshot =
    message.kind === 'produce' ? {...message, request: {...message.request, deltaTime: 0}} : message
  return encoder.encode(JSON.stringify(snapshot, encodeWorkerValue))
}

const bridgeBuffer = (response: ArrayBuffer | number[]) =>
  response instanceof ArrayBuffer ? response : Uint8Array.from(response).buffer

const fitSurface = (
  previous: SurfacePlacement,
  visible: SurfacePlacement,
  target: NativePlayerTarget,
) => {
  // Keep the last full-height surface while the keyboard reduces the visible stage.
  const retainsWidth = visible.width === previous.width
  const height = retainsWidth ? Math.max(visible.height, previous.height) : visible.height
  const backingHeight =
    height === visible.height
      ? target.height
      : retainsWidth && target.width === previous.backing[0]
        ? previous.backing[1]
        : Math.max(target.height, Math.round((height * target.width) / visible.width))
  const visibleRatio = target.height / backingHeight
  const [scaleX, scaleY, offsetX, offsetY] = target.view
  const [zoom, x, y] = target.fitCamera ?? [1, 0, 0]
  const backdrop = backdropMotion({x, y: y * visibleRatio, zoom})
  const limitPan = (offset: number) =>
    Math.max(-backdrop.panLimit, Math.min(backdrop.panLimit, offset))
  return {
    placement: {...visible, backing: [target.width, backingHeight] as const, height},
    target: {
      clipHeight: visibleRatio < 1 ? target.height : undefined,
      pictureView: [backdrop.scale, limitPan(backdrop.x), limitPan(backdrop.y)] as const,
      size: [target.width, backingHeight] as const,
      view: [scaleX, scaleY * visibleRatio, offsetX, 1 + (offsetY - 1) * visibleRatio] as const,
    },
  }
}

const followCanvas = (id: number, canvas: HTMLCanvasElement, initial: BackingSize) => {
  const controller = new AbortController()
  let placement = placementOf(canvas, initial)
  let previous = JSON.stringify(placement)
  let positioning = Promise.resolve()
  const move = (next: typeof placement, synchronize = false) => {
    if (controller.signal.aborted) {
      return positioning
    }
    const key = JSON.stringify(next)
    if (key !== previous) {
      placement = next
      previous = key
      positioning = positioning
        .catch(() => undefined)
        .then(() => invoke<void>('puppet_android_position', {id, placement: next, synchronize}))
    }
    return positioning
  }
  const refresh = () => {
    const [width, height] = placement.backing
    const {left, top} = placementOf(canvas, {height, width})
    // A layout observer can run before the player has a camera and buffer for the new size.
    return move({...placement, left, top}).catch((cause: unknown) =>
      console.warn('Cannot position the Android Puppet surface', cause),
    )
  }
  const observer = new ResizeObserver(refresh)
  observer.observe(canvas)
  globalThis.visualViewport?.addEventListener('scroll', refresh, {signal: controller.signal})
  return {
    close() {
      observer.disconnect()
      controller.abort()
    },
    async sync(target: NativePlayerTarget, synchronize = false) {
      const next = fitSurface(placement, placementOf(canvas, target), target)
      await move(next.placement, synchronize)
      return next.target
    },
  }
}

const connectSurface = (
  id: number,
  canvas: HTMLCanvasElement,
  size: BackingSize,
  colors: ReturnType<typeof readBackdrop>,
): NativePlayerSurface => {
  const coordinates = createCoordinateReceiver()
  const position = followCanvas(id, canvas, size)
  const stopBackdrop = followAndroidBackdrop(id, canvas)
  const stopColors = followStageColors(id, canvas, colors)
  const transfers = new AbortController()
  let nextObservation = 0
  let frameRate: number | undefined
  let presented: ReturnType<typeof fitSurface>['target'] | undefined
  let latestTarget: NativePlayerTarget | undefined
  let updating: Promise<void> | undefined
  let closed = false
  const updateViewport = async () => {
    try {
      while (latestTarget !== undefined) {
        if (closed) {
          return
        }
        const next = latestTarget
        latestTarget = undefined
        // Surface sizing must finish before submitting the viewport that uses it.
        // eslint-disable-next-line no-await-in-loop
        const target = await position.sync(next, true)
        const presentedSize = presented?.size ?? [size.width, size.height]
        const synchronizing = target.size.some((value, index) => value !== presentedSize[index])
        if (!closed && (synchronizing || latestTarget === undefined)) {
          // eslint-disable-next-line no-await-in-loop
          await invoke('puppet_android_redraw', {
            id,
            synchronize: synchronizing,
            target,
          })
          presented = target
        }
      }
    } finally {
      updating = undefined
    }
  }
  const updateFrameRate = (rate = DEFAULT_FRAME_RATE) => {
    if (rate !== frameRate) {
      frameRate = rate
      invoke('puppet_android_rate', {id, rate}).catch((cause: unknown) =>
        console.warn('Cannot request the Android Puppet frame rate', cause),
      )
    }
  }
  const positionFirstFrame = async (target: NativePlayerTarget | undefined) => {
    if (target === undefined) {
      return undefined
    }
    presented ??= await position.sync(target)
    return presented
  }
  const redraw = (target: NativePlayerTarget) => {
    latestTarget = target
    updating ??= updateViewport()
    return updating
  }
  const stopBackground = followStageBackground(id, canvas)
  return {
    close() {
      closed = true
      transfers.abort()
      stopBackdrop()
      stopColors()
      stopBackground()
      position.close()
      closeSurface(id).catch((error: unknown) =>
        console.warn('Cannot close the Puppet surface', error),
      )
    },
    async playback(message, target) {
      const section = message.kind === 'initialize-section' ? message : undefined
      const frame = message.kind === 'produce' ? message.request : undefined
      const observe = frame !== undefined && frame.input === undefined
      if (section !== undefined || message.kind === 'initialize') {
        coordinates.clear()
      }
      if (message.kind === 'reset') {
        nextObservation = 0
      }
      if (observe && frame.running && frame.time < nextObservation) {
        return {
          frame: {buffer: frame.buffer, generation: frame.generation, kind: 'stale'},
          id: message.id,
          kind: 'produced',
        }
      }
      if (frame !== undefined) {
        nextObservation = frame.time + OBSERVATION_INTERVAL_MS
        updateFrameRate(frame.frameRateLimit)
      }
      const bytes = await playbackBytes(message)
      const surfaceTarget = await positionFirstFrame(target)
      const response = await sendPacket<ArrayBuffer | number[]>(
        'puppet_android_play',
        {
          acknowledgedNotices: frame?.acknowledgedNotices,
          id,
          maximumFrameRate: frame?.frameRateLimit,
          observe: usesNativeClock(frame),
          reset: message.kind === 'reset' || message.kind === 'initialize' || section !== undefined,
          running: frame?.running,
          section: section?.id,
          target: surfaceTarget,
        },
        [bytes],
        section === undefined ? undefined : transfers.signal,
      )
      return decodePlayback({
        applyCoordinates: target === undefined ? undefined : coordinates.apply,
        bytes: bridgeBuffer(response),
        decode: decodeWorkerResponse,
        id: String(id),
        message,
      })
    },
    async present({display, vertices, ...viewport}) {
      const target = await position.sync(viewport)
      await sendPacket<ArrayBuffer>(
        'puppet_android_present',
        {
          display: display.length,
          id,
          target,
        },
        [display, vertices],
      )
      presented = target
      return new Uint8Array()
    },
    readAlpha: () => Promise.resolve(new Uint8Array()),
    redraw,
    release: () => Promise.resolve(),
  }
}

const createAndroidBackend = (
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
): NativePlayerBackend => ({
  kind: 'android',
  async open(resources) {
    signal.throwIfAborted()
    const colors = readBackdrop(canvas)
    const {backdrop, background} = colors
    const loading = Promise.all(resources.textures.map(readTexture)).then(
      (textures) => ({ok: true, textures}) as const,
      (cause: unknown) => ({cause, ok: false}) as const,
    )
    const id = await invoke<number>('puppet_android_attach', {
      background,
      dark: colors.dark,
      placement: placementOf(canvas, resources),
    })
    try {
      const result = await loading
      if (!result.ok) {
        throw result.cause
      }
      const {textures} = result
      signal.throwIfAborted()
      await sendPacket<void>(
        'puppet_android_open',
        {
          backdrop,
          id,
          metadata: resources.metadata,
          samples: resources.antialiasing === 'ssaa' ? 1 : MULTISAMPLE_COUNT,
          size: [resources.width, resources.height],
          textures: textures.map((texture) => texture.byteLength),
        },
        textures,
        signal,
      )
      signal.throwIfAborted()
      return connectSurface(id, canvas, resources, colors)
    } catch (cause) {
      await closeSurface(id).catch((error: unknown) =>
        console.warn('Cannot close the Puppet surface', error),
      )
      throw cause
    }
  },
})

export const openAndroidPlayer: NonNullable<UsePoffoPlayerProps['openNativePlayer']> = async (
  options,
  signal,
) => {
  if (!isTauri() || !navigator.userAgent.includes('Android')) {
    return undefined
  }
  try {
    return await createNativePlayer({
      ...options,
      nativeBackend: createAndroidBackend(options.canvas, signal),
    })
  } catch (cause) {
    if (!signal.aborted) {
      console.warn('Could not open the Android Puppet renderer', cause)
    }
    return null
  }
}
