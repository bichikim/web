import type {NativePlayerSurface} from '../native-backend'
import type {GeometryConnection} from '../geometry/types'
import {createRenderLoop} from './create-render-loop'
import type {ComputedRenderFrame} from '../internal/compute-render-frame'
import type {PlayerViewCamera} from '../view-camera'
import type {
  PlayerAlphaCapture,
  PlayerFramePresentation,
  PlayerRenderingInfo,
  PlayerRenderingOptions,
} from '../rendering-options'
import 'pixi.js/unsafe-eval'
import {Application, Container, RendererType, UPDATE_PRIORITY, type WebGLRenderer} from 'pixi.js'
import type {PuppetParameterValueMap} from '../../deformation'
import type {PuppetDocument} from '../document'
import type {MotionMix} from '../playback'
import {canReuseLayerResources, canReusePartResources} from '../internal/render-plan'
import {layoutPlayerRoot, type PuppetFit, type PuppetFraming} from '../internal/layout-player-root'
import type {RenderOverrides} from '../internal/render-overrides'
import {deferNativeDeformation} from '../internal/create-native-deformation'
import {applyRenderFrame} from './apply-render-frame'
import {replaceBackBufferPresentation} from './back-buffer-presentation'
import {documentUsesBackdropBlend} from './part-blend-filter'
import {initializeRuntimeParts} from './initialize-runtime-parts'
import {destroyRuntimeMask} from './part-mask'
import {destroyMaskTexturePool} from './mask-texture-pool'
import {renderMaskGroups} from './render-mask-groups'
import {configureBackdropCopies} from './backdrop-copies'
import {configureResolvedTargets} from './resolved-targets'
import {configureFilterResolves} from './filter-resolves'
import {configureBatchGradients} from './configure-batch-gradients'
import type {RuntimeLayer, RuntimePart} from './types'
import {createPartPicker} from './create-part-picker'

const MINIMUM_MASK_RESOLUTION = 0.01
const MILLISECONDS_PER_SECOND = 1000

export interface CreatePlayerRendererOptions extends PlayerRenderingOptions {
  /** Optional asynchronous sampling of resident wgpu frame alpha. */
  readonly alphaCapture?: PlayerAlphaCapture | undefined
  /** Uniform sizing within the screen; omitted to show the whole framed rectangle. */
  readonly fit?: PuppetFit
  readonly externalRendering?: () => boolean
  readonly canvas: HTMLCanvasElement
  /** Receives asynchronous GPU failures; omitted, callers observe them through flush. */
  readonly onRenderError?: (cause: Error) => void
  readonly document: PuppetDocument
  readonly onAfterRender?: (() => void) | undefined
  readonly onBeforeRender?: () => void
  readonly resolution?: number
  readonly framing?: PuppetFraming
  readonly resizeTo?: HTMLElement
  readonly viewportPadding?: number
}

const getRendererPreference = (options: CreatePlayerRendererOptions): Array<'webgl' | 'webgpu'> => {
  switch (options.renderer) {
    case undefined:
    case 'auto':
    case 'pixi':
      return ['webgl', 'webgpu']
    case 'pixi-webgl':
      return ['webgl']
    case 'pixi-webgpu':
      return ['webgpu']
    case 'wgpu':
      throw new Error('The wgpu renderer cannot be initialized by Pixi')
    default: {
      const exhaustive: never = options.renderer
      throw new Error(`Unknown renderer preference: ${exhaustive}`)
    }
  }
}

export interface PlayerRenderer {
  /** Borrows the native playback transport on the same device as this renderer. */
  readonly nativePlayback?: NativePlayerSurface['playback'] | undefined
  /** Creates a lease for geometry on this device; omitted, geometry remains independently evaluated. */
  readonly connectGeometry?: () => Promise<GeometryConnection | undefined>
  /** Starts drawing a completed successor without changing the displayed frame. */
  readonly prepareFrame?: (frame: ComputedRenderFrame) => void
  /** Releases device geometry and resolves once an in-flight draw no longer borrows the coordinates. */
  readonly releasePreparedFrame?: (frame: ComputedRenderFrame) => void | Promise<void>

  /** Submits a prepared frame and resolves once it is displayed, when presentation is asynchronous. */
  readonly presentFrame?:
    | ((frame: ComputedRenderFrame) => Promise<PlayerFramePresentation>)
    | undefined
  /** Waits for pending presentation; omitted by synchronous renderers. */
  flush?(): Promise<void>
  /** Whether prepared images wait for the next display refresh; omitted, display immediately. */
  /** Cancels pending display without changing the last displayed image. */
  cancelPresentation?(): void
  /** Borrows a computed frame for this call; copies its vertices into owned GPU geometry. */
  applyPreparedFrame(frame: ComputedRenderFrame): void
  applyFrame(
    mix: MotionMix,
    parameterValues: PuppetParameterValueMap,
    poseOpacityByPartId?: ReadonlyMap<string, number>,
    overrides?: RenderOverrides,
  ): void
  destroy(): void
  /** Part IDs of the last applied frame in paint order, back to front. */
  getPaintOrder(): ReadonlyArray<string>
  /** Deformed vertices of the last applied frame in document coordinates. */
  getPartVertices(partId: string): ArrayLike<number> | undefined
  /** Reads renderer-owned geometry from the image shown on the canvas. */
  readonly hitTestDisplayed?:
    | ((point: {readonly x: number; readonly y: number}) => string | undefined)
    | undefined
  /** Returns a painted part at document coordinates. */
  pickPart(point: {readonly x: number; readonly y: number}): string | undefined
  getRenderingInfo(): PlayerRenderingInfo
  /** Converts canvas CSS pixels to document coordinates. */
  toDocumentPoint(point: {readonly x: number; readonly y: number}): {x: number; y: number}
  redraw(): void
  resize(resolution?: number): void
  setFit(fit: PuppetFit): void
  setViewCamera(camera: PlayerViewCamera): void
  setRunning(running: boolean): void
  subscribeFrame(onFrame: (deltaTime: number) => void): void
  /** Defers compatible geometry changes until the next applied frame when requested. */
  updateDocument(document: PuppetDocument, deferred?: boolean): boolean
}

interface RenderPartMasksOptions {
  readonly application: Application
  readonly externalRendering: boolean
  readonly layerById: ReadonlyMap<string, RuntimeLayer>
  readonly partById: ReadonlyMap<string, RuntimePart>
  readonly root: Container
}

/** Masks of visible parts and layers with the vertex arrays that bound them. */
const visibleMasks = (options: RenderPartMasksOptions) => [
  ...[...options.partById.values()].flatMap((part) =>
    part.mask !== undefined && part.mesh.visible && part.mesh.renderable && part.mesh.alpha > 0
      ? [{mask: part.mask, vertexSets: [part.vertices]}]
      : [],
  ),
  ...[...options.layerById.values()].flatMap((layer) =>
    layer.mask !== undefined && layer.container.visible && layer.memberPartIds.length > 0
      ? [
          {
            mask: layer.mask,
            // The members' own arrays bound the layer; they are not copied into one.
            vertexSets: layer.memberPartIds.flatMap((partId) => {
              const vertices = options.partById.get(partId)?.vertices
              return vertices === undefined ? [] : [vertices]
            }),
          },
        ]
      : [],
  ),
]

const renderPartMasks = (options: RenderPartMasksOptions) => {
  const masks = visibleMasks(options)
  if (masks.length === 0) {
    return
  }
  const {application, root} = options
  const zoom = root.scale.x
  const viewport = {
    height: application.screen.height / zoom,
    width: application.screen.width / zoom,
    x: -root.position.x / zoom,
    y: -root.position.y / zoom,
  }
  const resolution = Math.max(MINIMUM_MASK_RESOLUTION, application.renderer.resolution * zoom)
  if (options.externalRendering) {
    // External drawing can change the shared WebGL state before the mask passes.
    application.renderer.resetState()
  }
  renderMaskGroups({renderer: application.renderer, requests: masks, resolution, viewport})
}

const createApplication = async (options: CreatePlayerRendererOptions) => {
  const application = new Application()
  const resizeTarget = options.resizeTo ?? options.canvas.parentElement
  // Pixi allocates the initial surface before its resize plugin runs.
  const initialSize =
    resizeTarget === null
      ? options.document.viewport
      : {
          height: Math.max(1, resizeTarget.clientHeight),
          width: Math.max(1, resizeTarget.clientWidth),
        }
  await application.init({
    antialias: options.antialiasing !== 'ssaa',
    autoDensity: true,
    backgroundAlpha: 0,
    canvas: options.canvas,
    height: initialSize.height,
    preference: getRendererPreference(options),
    resolution: options.resolution ?? Math.min(window.devicePixelRatio, 2),
    // WebGL reads the drawn scene for backdrop blending only through a back buffer.
    useBackBuffer: documentUsesBackdropBlend(options.document),
    width: initialSize.width,
    ...(resizeTarget === null ? {} : {resizeTo: resizeTarget}),
  })
  if (documentUsesBackdropBlend(options.document)) {
    configureBackdropCopies(application.renderer.filter)
  }
  if (
    application.renderer?.type !== undefined &&
    application.renderer.type === RendererType.WEBGL
  ) {
    configureResolvedTargets(application.renderer as WebGLRenderer)
    configureFilterResolves(application.renderer as WebGLRenderer)
    configureBatchGradients(application.renderer as WebGLRenderer)
  }
  const presentation = replaceBackBufferPresentation(
    (application.renderer as {backBuffer?: unknown} | undefined)?.backBuffer,
  )
  if (presentation === 'unsupported') {
    console.warn('Puppet player could not replace the PixiJS back buffer presentation.')
  }
  return application
}

const resizeApplication = (application: Application, resolution?: number) => {
  if (resolution !== undefined && application.renderer.resolution !== resolution) {
    application.renderer.resolution = resolution
  }
  application.resize()
}

/** Releases the masks and filters of parts and offscreen layers. */
const destroyRuntimeFilters = (items: ReadonlyArray<RuntimeLayer | RuntimePart>) => {
  for (const item of items) {
    if (item.mask !== undefined) {
      destroyRuntimeMask(item.mask)
    }
    item.colorFilter?.destroy()
    item.blendFilter?.filter.destroy()
  }
}

const updatePartGeometry = (
  document: PuppetDocument,
  partById: ReadonlyMap<string, RuntimePart>,
) => {
  for (const part of document.parts) {
    const runtimePart = partById.get(part.id)
    if (runtimePart !== undefined) {
      runtimePart.restVertices = part.mesh.vertices
      runtimePart.vertices = new Float32Array(runtimePart.restVertices)
      runtimePart.mesh.geometry.positions = runtimePart.vertices
      runtimePart.mesh.geometry.uvs = new Float32Array(part.mesh.uvs)
      runtimePart.mesh.geometry.indices = new Uint32Array(part.mesh.indices)
    }
  }
}

// eslint-disable-next-line max-lines-per-function -- Owns one GPU resource lifetime.
export const createPlayerRenderer = async (
  options: CreatePlayerRendererOptions,
): Promise<PlayerRenderer> => {
  const application = await createApplication(options)
  const root = new Container()
  const partById = new Map<string, RuntimePart>()
  const layerById = new Map<string, RuntimeLayer>()
  let {document} = options
  let fit = options.fit ?? 'contain'
  let pendingDocument: PuppetDocument | undefined
  let getNative = deferNativeDeformation(document)
  let camera: PlayerViewCamera | undefined
  let paintOrder: ReadonlyArray<string> = []
  let destroyed = false
  let running = true
  let masksDirty = false
  const restoreContext = () => {
    // Restored render textures have storage again, but their mask pixels were lost.
    masksDirty = true
    redraw()
  }
  const destroy = () => {
    if (destroyed) {
      return
    }
    destroyed = true
    options.canvas.removeEventListener('webglcontextrestored', restoreContext)
    getNative = () => undefined
    destroyRuntimeFilters([...partById.values(), ...layerById.values()])
    destroyMaskTexturePool(application.renderer)
    for (const {mesh} of partById.values()) {
      // Mask-only parts never enter the display tree destroyed by Application.
      if (mesh.parent === null) {
        mesh.destroy({texture: true, textureSource: true})
      }
    }
    application.destroy(
      {removeView: false},
      {children: true, context: false, texture: true, textureSource: true},
    )
  }
  try {
    await initializeRuntimeParts({
      antialias: options.antialiasing !== 'ssaa',
      document,
      layerById,
      partById,
      root,
    })
    application.stage.addChild(root)
  } catch (error) {
    destroy()
    throw new Error('Puppet player resource initialization failed', {cause: error})
  }
  const commitDocument = (nextDocument: PuppetDocument) => {
    document = nextDocument
    pendingDocument = undefined
    getNative = deferNativeDeformation(document)
    updatePartGeometry(document, partById)
  }
  const commitPending = () => {
    if (pendingDocument !== undefined) {
      commitDocument(pendingDocument)
    }
  }
  const layoutRoot = () =>
    layoutPlayerRoot({
      camera,
      document,
      fit,
      framing: options.framing,
      root,
      screen: application.screen,
      viewportPadding: options.viewportPadding,
    })
  const externalRendering = () =>
    options.externalRendering?.() ?? options.onAfterRender !== undefined
  const renderMasks = () => {
    renderPartMasks({
      application,
      externalRendering: externalRendering(),
      layerById,
      partById,
      root,
    })
    masksDirty = false
  }
  const flushMasks = () => {
    if (!destroyed && masksDirty) {
      renderMasks()
    }
  }
  const submitRender = () => {
    const {renderer} = application
    if (renderer?.type !== undefined && renderer.type === RendererType.WEBGL) {
      const webgl = renderer as WebGLRenderer
      webgl.gl.flush()
    }
  }
  const renderLoop = createRenderLoop({
    externalRendering,
    render(external, phase) {
      if (destroyed) {
        return
      }
      flushMasks()
      const shared = external && options.onAfterRender !== undefined
      if (shared) {
        options.onBeforeRender?.()
        application.renderer.resetState()
      }
      application.render()
      if (shared) {
        // A synchronous canvas consumer runs before the browser's implicit frame submission.
        submitRender()
        options.onAfterRender?.()
        application.renderer.resetState()
      }
      if (phase === 'immediate') {
        submitRender()
      }
    },
  })
  application.ticker.remove(application.render, application)
  application.ticker.add(renderLoop.tick, undefined, UPDATE_PRIORITY.LOW)
  const {redraw} = renderLoop
  options.canvas.addEventListener('webglcontextrestored', restoreContext)
  const emptyMix: MotionMix = {
    groupOpacitySamples: new Map(),
    modelOpacity: 1,
    motionParameterValues: {},
    parameterValues: {},
    vertexSamples: new Map(),
  }
  const pickPart = createPartPicker({
    canvas: options.canvas,
    layers: layerById,
    order: () => paintOrder,
    parts: partById,
  })
  return {
    applyFrame(mix, parameterValues, poseOpacityByPartId, overrides) {
      commitPending()
      paintOrder = applyRenderFrame({
        document,
        layerById,
        layoutRoot,
        mix,
        native: getNative(),
        overrides,
        parameterValues,
        partById,
        poseOpacityByPartId,
        root,
      })
      renderMasks()
      renderLoop.invalidate()
    },
    applyPreparedFrame(prepared) {
      commitPending()
      paintOrder = applyRenderFrame({
        document,
        layerById,
        layoutRoot,
        mix: emptyMix,
        parameterValues: {},
        partById,
        prepared,
        root,
      })
      masksDirty = true
      renderLoop.invalidate()
    },
    destroy,
    getPaintOrder: () => paintOrder,
    getPartVertices: (partId) => partById.get(partId)?.vertices,
    getRenderingInfo: () => ({
      antialiasing: options.antialiasing === 'ssaa' ? 'ssaa' : 'msaa',
      renderer:
        application.renderer?.type !== undefined &&
        application.renderer.type === RendererType.WEBGPU
          ? 'webgpu'
          : 'webgl',
    }),
    pickPart,
    redraw,
    resize(resolution) {
      resizeApplication(application, resolution)
      layoutRoot()
      renderMasks()
      redraw()
    },
    setFit(nextFit) {
      if (destroyed || nextFit === fit) {
        return
      }
      fit = nextFit
      layoutRoot()
      renderMasks()
      redraw()
    },
    setRunning(nextRunning) {
      if (destroyed) {
        return
      }
      if (!nextRunning) {
        renderLoop.flush()
      }
      if (nextRunning === running) {
        return
      }
      running = nextRunning
      if (running) {
        application.start()
      } else {
        application.stop()
      }
    },
    setViewCamera(nextCamera) {
      if (destroyed) {
        return
      }
      camera = nextCamera
      layoutRoot()
      masksDirty = true
      renderLoop.invalidate()
    },
    subscribeFrame(onFrame) {
      application.ticker.add((ticker) => {
        if (!destroyed) {
          onFrame(Math.max(0, ticker.deltaMS / MILLISECONDS_PER_SECOND))
        }
      })
    },
    toDocumentPoint(point) {
      const local = root.toLocal(point)
      return {x: local.x, y: local.y}
    },
    updateDocument(nextDocument, deferred = false) {
      if (
        destroyed ||
        !canReusePartResources(document, nextDocument) ||
        !canReuseLayerResources(document, nextDocument) ||
        documentUsesBackdropBlend(document) !== documentUsesBackdropBlend(nextDocument)
      ) {
        return false
      }
      if (deferred) {
        pendingDocument = nextDocument
      } else {
        commitDocument(nextDocument)
      }
      return true
    },
  }
}
