import type {PuppetDocument, PuppetPoint} from '../document'
import type {ParameterDrag, ParameterDragOptions} from '../parameter-drag'
import type {PlayerRenderer} from '../rendering/create-player-renderer'
import {preparePartPose, samplePartPose} from './create-part-pose-sampler'
import {solveParameterPose} from './solve-parameter-pose'
import {createParameterDragWorker} from './create-parameter-drag-worker'
import {targetPartPose} from './parameter-drag-worker-input'

interface CreateParameterDragOptions extends ParameterDragOptions {
  readonly document: () => PuppetDocument | undefined
  readonly renderer: PlayerRenderer
  readonly values: () => Readonly<Record<string, number>>
}

export const createParameterDrag = (
  options: CreateParameterDragOptions,
): ParameterDrag | undefined => {
  const {renderer, values, parameterIds} = options
  const document = options.document()
  if (document === undefined) {
    return undefined
  }
  const point = renderer.toDocumentPoint(options.point)
  const partId = options.partId ?? renderer.pickPart(point)
  const vertices = partId === undefined ? undefined : renderer.getPartVertices(partId)
  const parameters = parameterIds.flatMap(
    (id) =>
      document.parameters?.filter(
        (parameter) => parameter.id === id && parameter.maximum > parameter.minimum,
      ) ?? [],
  )
  if (
    partId === undefined ||
    vertices === undefined ||
    parameterIds.length === 0 ||
    parameters.length !== parameterIds.length ||
    new Set(parameterIds).size !== parameterIds.length
  ) {
    return undefined
  }
  const input = preparePartPose({document, partId, point, vertices})
  if (input === undefined) {
    return undefined
  }
  const pixel = renderer.toDocumentPoint({x: options.point.x + 1, y: options.point.y + 1})
  const PIXEL_TOLERANCE = 0.25
  const tolerance = Math.hypot(pixel.x - point.x, pixel.y - point.y) * PIXEL_TOLERANCE
  const ANGLE_DISTANCE_RATIO = 0.03
  const model = {
    angleScale: options.preserveAngle
      ? Math.max(document.viewport.width, document.viewport.height) * ANGLE_DISTANCE_RATIO
      : 0,
    initialValues: {...values()},
    input,
    mobility: options.mobility,
    origin: point,
    parameters,
    tolerance,
  }
  const jointValues = (solved: Readonly<Record<string, number>>) =>
    Object.fromEntries(parameterIds.map((id) => [id, solved[id]!]))
  const asyncSolve =
    renderer.getRenderingInfo().nativeSurface === 'android' && typeof Worker === 'function'
  let local:
    | {
        sample: ReturnType<typeof samplePartPose>
        pose: ReturnType<ReturnType<typeof samplePartPose>>
      }
    | undefined
  let worker: ReturnType<typeof createParameterDragWorker>
  return {
    solve(position) {
      if (options.document() !== document) {
        return {}
      }
      if (local === undefined) {
        const sample = samplePartPose(input)
        local = {pose: sample(model.initialValues), sample}
      }
      const solved = solveParameterPose({
        ...model,
        sample: local.sample,
        target: targetPartPose(local.pose, point, renderer.toDocumentPoint(position)),
        values: values(),
      })
      return jointValues(solved)
    },
    ...(asyncSolve
      ? {
          dispose: () => worker?.close(),
          async solveAsync(position: PuppetPoint) {
            if (options.document() !== document) {
              return {}
            }
            worker ??= createParameterDragWorker(model)
            if (worker === undefined) {
              throw new Error('Cannot start parameter drag worker')
            }
            return jointValues(await worker.solve(renderer.toDocumentPoint(position), values()))
          },
        }
      : {}),
  }
}
