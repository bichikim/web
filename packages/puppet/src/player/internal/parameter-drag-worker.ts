import {samplePartPose} from './create-part-pose-sampler'
import {solveParameterPose} from './solve-parameter-pose'
import {type JointDragWorkerRequest, targetPartPose} from './parameter-drag-worker-input'
import type {PuppetPoint} from '../document'

type Solve = (
  point: PuppetPoint,
  values: Readonly<Record<string, number>>,
) => Readonly<Record<string, number>>
let solve: Solve | undefined

globalThis.onmessage = (event: MessageEvent<JointDragWorkerRequest>) => {
  const request = event.data
  if (request.kind === 'initialize') {
    const {initialValues, input, origin, ...options} = request.model
    const sample = samplePartPose(input)
    const pose = sample(initialValues)
    solve = (point, values) =>
      solveParameterPose({...options, sample, target: targetPartPose(pose, origin, point), values})
    return
  }
  if (solve !== undefined) {
    globalThis.postMessage(solve(request.point, request.values))
  }
}
