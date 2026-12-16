import type {PuppetPart, PuppetPoint, PuppetSceneNode} from '../document'
import type {PartPoseInput} from './create-part-pose-sampler'
import type {ParameterPose} from './solve-parameter-pose'

export interface JointDragWorkerModel {
  readonly angleScale: number
  readonly mobility: readonly number[] | undefined
  readonly tolerance: number
  readonly origin: PuppetPoint
  readonly initialValues: Readonly<Record<string, number>>
  readonly parameters: readonly {
    id: string
    minimum: number
    maximum: number
    defaultValue: number
  }[]
  readonly input: PartPoseInput
}

export type JointDragWorkerRequest =
  | {readonly kind: 'initialize'; readonly model: JointDragWorkerModel}
  | {
      readonly kind: 'solve'
      readonly point: PuppetPoint
      readonly values: Readonly<Record<string, number>>
    }

export const targetPartPose = (
  pose: ParameterPose,
  origin: PuppetPoint,
  point: PuppetPoint,
): ParameterPose => ({
  angle: pose.angle,
  x: pose.x + point.x - origin.x,
  y: pose.y + point.y - origin.y,
})

const withoutTexture = (part: PuppetPart): PuppetPart => ({
  ...part,
  texture: {...part.texture, src: ''},
})

const listNodes = (node: PuppetSceneNode): readonly string[] =>
  node.kind === 'part' ? [node.id] : [node.id, ...node.children.flatMap(listNodes)]

/** A pose worker never needs sprite bytes, motions, or bindings on unrelated branches. */
export const parameterDragWorkerInput = (input: PartPoseInput): PartPoseInput => {
  const {document} = input
  const targets = new Set([
    ...(document.scene?.roots.flatMap(listNodes) ?? []),
    ...(document.glue?.map(({id}) => id) ?? []),
  ])
  const bindings = document.parameterBindings?.filter(
    (binding) =>
      [
        binding.targetDeformerIds,
        binding.targetGroupIds,
        binding.targetPartIds,
        binding.targetGlueIds,
      ].some((ids) => ids?.some((id) => targets.has(id))) ||
      binding.keyforms.some(
        (form) =>
          form.parts.some(({partId}) => targets.has(partId)) ||
          form.deformers?.some(({nodeId}) => targets.has(nodeId)) ||
          form.groups?.some(({groupId}) => targets.has(groupId)) ||
          form.glue?.some(({id}) => targets.has(id)),
      ),
  )
  return {
    anchor: input.anchor,
    document: {
      colorComposition: document.colorComposition,
      format: document.format,
      glue: document.glue,
      motions: [],
      parameterBindings: bindings,
      parameters: document.parameters,
      parts: document.parts.map(withoutTexture),
      scene: document.scene,
      version: document.version,
      viewport: document.viewport,
    },
    part: withoutTexture(input.part),
  }
}
