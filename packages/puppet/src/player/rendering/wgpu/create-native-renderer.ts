import type {
  NativePlayerBackend,
  NativePlayerSurface,
  NativePlayerSurfaceKind,
  NativePlayerTarget,
} from '../../native-backend'
import type {ComputedRenderFrame} from '../../internal/compute-render-frame'
import type {PlayerFramePresentation} from '../../rendering-options'
import type {CreatePlayerRendererOptions, PlayerRenderer} from '../create-player-renderer'
import {createNativePlayback} from './create-native-playback'
import {createGpuFrameStore} from './create-frame-store'
import {createGpuView} from './create-view'
import {createGpuClock} from './create-clock'
import {createWgpuPicker, type PickerTexture} from './create-picker'
import {describeMeshes} from './describe-meshes'
import {loadTextureImage} from '../../internal/load-texture-image'
import {preparedTexture} from '../../internal/prepared-document'
import {packDisplay} from './display'

interface NativeRendererResources {
  readonly frames: ReturnType<typeof createGpuFrameStore>
  readonly view: ReturnType<typeof createGpuView>
  readonly images: Map<string, PickerTexture>
  readonly kind: NativePlayerSurfaceKind
  readonly surface: NativePlayerSurface
}

const resizeInputCanvas = (canvas: HTMLCanvasElement, {width, height}: NativePlayerTarget) => {
  if (canvas.width !== width) {
    canvas.width = width
  }
  if (canvas.height !== height) {
    canvas.height = height
  }
}

const renderingInfo = (
  kind: NativePlayerSurfaceKind,
  antialiasing: CreatePlayerRendererOptions['antialiasing'],
): ReturnType<PlayerRenderer['getRenderingInfo']> => ({
  antialiasing: kind === 'android' && antialiasing === 'ssaa' ? 'ssaa' : 'msaa',
  nativeSurface: kind,
  renderer: 'webgpu',
  runtime: 'wgpu',
})

const createFramePicker = (
  canvas: HTMLCanvasElement,
  frames: NativeRendererResources['frames'],
  images: NativeRendererResources['images'],
) =>
  createWgpuPicker({
    canvas,
    document: frames.document,
    frame: frames.frame,
    images,
    vertices: frames.getPartVertices,
  })

const readViewport = (
  view: NativeRendererResources['view'],
  includeCamera: boolean,
): NativePlayerTarget => ({
  ...view.pixels(),
  ...(includeCamera ? {fitCamera: view.fitCamera()} : {}),
  view: view.transform(),
})

const createAndroidViewport = (
  options: CreatePlayerRendererOptions,
  view: NativeRendererResources['view'],
  redraw: NonNullable<NativePlayerSurface['redraw']>,
) => {
  let update = Promise.resolve()
  const refresh = () => {
    const target = readViewport(view, true)
    resizeInputCanvas(options.canvas, target)
    view.setDisplayed(target.view)
    update = redraw(target).catch((cause: unknown) => {
      options.onRenderError?.(new Error('Native viewport could not be updated', {cause}))
    })
  }
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(refresh)
  observer?.observe(options.resizeTo ?? options.canvas.parentElement ?? options.canvas)
  return {
    close: () => observer?.disconnect(),
    flush: () => update,
    redraw: refresh,
  }
}

const drawNativeFrame = async (
  frame: ComputedRenderFrame,
  target: NativePlayerTarget,
  resources: Pick<NativeRendererResources, 'frames' | 'surface'>,
  resident: boolean,
) => {
  const {surface, frames} = resources
  if (resident && surface.redraw !== undefined) {
    await surface.redraw(target)
    return undefined
  }
  return surface.present({
    ...target,
    display: packDisplay(frame.frame, frames.partIndex),
    ...(frame.geometry === undefined ? {} : {frame: frame.geometry.frame}),
    vertices: frame.vertices,
  })
}

const attachNativeRenderer = (
  options: CreatePlayerRendererOptions,
  {frames, images, kind, surface, view}: NativeRendererResources,
): PlayerRenderer => {
  const clock = createGpuClock()
  let disposed = false
  let generation = 0
  let redrawPending = false
  let nativeFrameDisplayed = false
  const viewport =
    kind === 'android' && surface.redraw !== undefined
      ? createAndroidViewport(options, view, surface.redraw)
      : undefined
  let pending = Promise.resolve<PlayerFramePresentation>('superseded')
  const targetViewport = () => readViewport(view, kind === 'android')
  const playback = createNativePlayback({
    beforeRender: options.onBeforeRender,
    capture: options.alphaCapture,
    revision: () => (disposed ? undefined : generation),
    surface,
    viewport: targetViewport,
    waitForRedraw: () => pending,
  })
  const showFrame = (
    frame: ComputedRenderFrame,
    document: ReturnType<typeof frames.document>,
    target: NativePlayerTarget,
    native = false,
  ) => {
    if (kind !== 'android' || !nativeFrameDisplayed || !native) {
      resizeInputCanvas(options.canvas, target)
      view.setDisplayed(target.view)
    }
    nativeFrameDisplayed = native
    frames.show(frame, document)
    options.onAfterRender?.()
  }
  const submit = (frame: ComputedRenderFrame): Promise<PlayerFramePresentation> => {
    generation += 1
    const request = generation
    const document = frames.document()
    const show = async (): Promise<PlayerFramePresentation> => {
      if (disposed || request !== generation) {
        return disposed ? 'destroyed' : 'superseded'
      }
      const viewportSnapshot = targetViewport()
      const alpha = playback.requestAlpha()
      options.onBeforeRender?.()
      const resident =
        surface.redraw !== undefined &&
        nativeFrameDisplayed &&
        frames.isDisplayed(frame) &&
        alpha === undefined
      const target = {...viewportSnapshot, alpha}
      const sample = await drawNativeFrame(frame, target, {frames, surface}, resident)
      if (disposed || request !== generation) {
        return disposed ? 'destroyed' : 'superseded'
      }
      showFrame(frame, document, target, resident)
      if (alpha !== undefined && sample !== undefined) {
        playback.alphaSample(alpha, sample)
      }
      return 'presented'
    }
    pending = pending.then(show, show)
    return pending
  }
  const redraw = () => {
    if (!disposed && nativeFrameDisplayed && viewport !== undefined) {
      viewport.redraw()
      return
    }
    if (playback.drawing()) {
      redrawPending = true
      return
    }
    const frame = frames.redrawable()
    if (!disposed && frame !== undefined) {
      submit(frame).catch((cause: unknown) => {
        options.onRenderError?.(new Error('Native frame could not be displayed', {cause}))
      })
    }
  }
  const redrawOnChange =
    <Value>(apply: (value: Value) => void) =>
    (value: Value) => {
      apply(value)
      redraw()
    }

  return {
    applyFrame: frames.applyFrame,
    applyPreparedFrame: frames.applyPreparedFrame,
    cancelPresentation() {
      generation += 1
      redrawPending = false
      frames.cancel()
    },
    destroy() {
      disposed = true
      generation += 1
      clock.destroy()
      viewport?.close()
      images.forEach(closePickingTexture)
      images.clear()
      surface.close()
    },
    async flush() {
      await pending
      await viewport?.flush()
    },
    getPaintOrder: frames.getPaintOrder,
    getPartVertices: frames.getPartVertices,
    getRenderingInfo: () => renderingInfo(kind, options.antialiasing),
    hitTestDisplayed: (point) => frames.hitTest(view.toDocumentPoint(point)),
    nativePlayback: playback.nativePlayback,
    pickPart: createFramePicker(options.canvas, frames, images),
    async presentFrame(frame) {
      frames.applyPreparedFrame(frame)
      const target = frame.nativeTarget
      if (target === undefined) {
        return submit(frame)
      }
      showFrame(frame, frames.document(), target, true)
      if (target.alpha !== undefined) {
        playback.readAlpha(target.alpha)
      }
      if (redrawPending) {
        redrawPending = false
        redraw()
      }
      return 'presented'
    },
    redraw,
    async releasePreparedFrame(frame) {
      const token = frame.geometry
      if (!disposed && token !== undefined) {
        await surface.release(token.frame)
      }
    },
    resize: redrawOnChange(view.resize),
    setFit: redrawOnChange(view.setFit),
    setRunning: clock.setRunning,
    setViewCamera: redrawOnChange(view.setViewCamera),
    subscribeFrame: clock.subscribeFrame,
    toDocumentPoint: view.toDocumentPoint,
    updateDocument: frames.updateDocument,
  }
}

const closePickingTexture = (image: PickerTexture) => {
  if ('naturalWidth' in image) {
    image.removeAttribute('src')
  } else {
    image.close()
  }
}

const loadPickingTexture = async (
  source: string | Blob,
  android: boolean,
): Promise<PickerTexture> => {
  const image = await loadTextureImage(source, {preferBlob: android})
  if (!android || typeof createImageBitmap !== 'function') {
    return image
  }
  try {
    const bitmap = await createImageBitmap(image)
    image.removeAttribute('src')
    return bitmap
  } catch {
    return image
  }
}

/** Keeps the transparent canvas as the input surface while the platform owns the pixels. */
export const createNativeRenderer = async (
  options: CreatePlayerRendererOptions,
  backend: NativePlayerBackend,
): Promise<PlayerRenderer> => {
  const frames = createGpuFrameStore(options.document)
  const android = backend.kind === 'android'
  const view = createGpuView(options, frames.document, android)
  const sources = [...new Set(options.document.parts.map((part) => part.texture.src))]
  const textures = sources.map((source) => preparedTexture(options.document, source) ?? source)
  const loadImages = async () => {
    const results = await Promise.allSettled(
      sources.map(
        async (source, index) =>
          [source, await loadPickingTexture(textures[index]!, android)] as const,
      ),
    )
    const images = new Map(
      results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])),
    )
    const failure = results.find((result) => result.status === 'rejected')
    if (failure !== undefined) {
      images.forEach(closePickingTexture)
      throw failure.reason
    }
    return images
  }
  const open = () =>
    backend.open({
      ...view.pixels(),
      ...(options.antialiasing === undefined ? {} : {antialiasing: options.antialiasing}),
      metadata: describeMeshes(options.document, sources),
      textures,
    })
  const opening = android ? open() : undefined
  const loading = loadImages()
  try {
    const [images, surface] = await Promise.all([loading, opening])
    return attachNativeRenderer(options, {
      frames,
      images,
      kind: backend.kind ?? 'metal',
      surface: surface ?? (await open()),
      view,
    })
  } catch (cause) {
    loading.then(
      (images) => images.forEach(closePickingTexture),
      () => undefined,
    )
    if (opening !== undefined) {
      opening.then(
        (surface) => surface.close(),
        () => undefined,
      )
    }
    throw cause
  }
}
