import {PUPPET_SPATIAL_OBJECT_MAX_DEPTH} from '../document'
import type {PoffoComplexityLimits} from '../poffo-file/types'
import {documentStructureFits} from './document-structure-fits'
import {isParameterVisibility} from './parse-parameter-visibility'
import {isRecord} from './parse-primitives'

const COORDINATES_PER_POINT = 2
const INDICES_PER_TRIANGLE = 3
const LAYER_RULE_PART_PASSES = 3
const COORDINATES_PER_SPATIAL_VERTEX = 3

const entries = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])
const textLength = (value: unknown) => (typeof value === 'string' ? value.length : 0)

const expressionsFit = (expressions: readonly unknown[], limits: PoffoComplexityLimits) => {
  if (expressions.length > (limits.expressions ?? Infinity)) {
    return false
  }
  if (limits.expressionParameters === undefined && limits.expressionTextUnits === undefined) {
    return true
  }
  let parametersRemaining = limits.expressionParameters ?? Infinity
  let textRemaining = limits.expressionTextUnits ?? Infinity
  for (const expression of expressions) {
    if (!isRecord(expression)) {
      return false
    }
    const parameters = entries(expression.parameters)
    parametersRemaining -= parameters.length
    textRemaining -= textLength(expression.id) + textLength(expression.name)
    if (parametersRemaining < 0 || textRemaining < 0) {
      return false
    }
    for (const parameter of parameters) {
      textRemaining -= isRecord(parameter) ? textLength(parameter.parameterId) : 0
      if (textRemaining < 0) {
        return false
      }
    }
  }
  return true
}

const hitAreasFit = (areas: readonly unknown[], limits: PoffoComplexityLimits) => {
  if (areas.length > (limits.hitAreas ?? Infinity)) {
    return false
  }
  if (limits.hitAreaPartReferences === undefined && limits.hitAreaTextUnits === undefined) {
    return true
  }
  let referencesRemaining = limits.hitAreaPartReferences ?? Infinity
  let textRemaining = limits.hitAreaTextUnits ?? Infinity
  for (const area of areas) {
    if (!isRecord(area)) {
      return false
    }
    const partIds = entries(area.partIds)
    referencesRemaining -= partIds.length
    textRemaining -= textLength(area.id)
    if (referencesRemaining < 0 || textRemaining < 0) {
      return false
    }
    for (const id of partIds) {
      textRemaining -= textLength(id)
      if (textRemaining < 0) {
        return false
      }
    }
  }
  return true
}

const parameterGroupsFit = (groups: readonly unknown[], limits: PoffoComplexityLimits) => {
  if (groups.length > (limits.parameterGroups ?? Infinity)) {
    return false
  }
  if (limits.parameterGroupTextUnits === undefined) {
    return true
  }
  let remaining = limits.parameterGroupTextUnits
  for (const group of groups) {
    if (!isRecord(group)) {
      return false
    }
    remaining -= textLength(group.id) + textLength(group.name) + textLength(group.groupId)
    if (remaining < 0) {
      return false
    }
  }
  return true
}

const parameterOptionsFit = (parameters: readonly unknown[], limits: PoffoComplexityLimits) => {
  if (limits.parameterOptions === undefined && limits.parameterOptionTextUnits === undefined) {
    return true
  }
  let optionsRemaining = limits.parameterOptions ?? Infinity
  let textRemaining = limits.parameterOptionTextUnits ?? Infinity
  for (const parameter of parameters) {
    if (!isRecord(parameter)) {
      return false
    }
    const options = entries(parameter.options)
    optionsRemaining -= options.length
    if (optionsRemaining < 0) {
      return false
    }
    for (const option of options) {
      textRemaining -= isRecord(option) ? textLength(option.label) : 0
      if (textRemaining < 0) {
        return false
      }
    }
  }
  return true
}

const psdSourcesFit = (parts: readonly unknown[], limits: PoffoComplexityLimits['psdSource']) => {
  if (!limits) {
    return true
  }
  let entriesRemaining = limits.pathEntries
  let textRemaining = limits.textUnits
  return parts.every((part) => {
    if (!isRecord(part)) {
      return false
    }
    const {psdSource} = part
    if (psdSource === undefined) {
      return true
    }
    if (!isRecord(psdSource) || !Array.isArray(psdSource.path)) {
      return false
    }
    entriesRemaining -= psdSource.path.length
    textRemaining -= textLength(psdSource.documentId) + textLength(psdSource.fileName)
    if (entriesRemaining < 0 || textRemaining < 0) {
      return false
    }
    for (const segment of psdSource.path) {
      textRemaining -= textLength(segment)
      if (textRemaining < 0) {
        return false
      }
    }
    return true
  })
}

const meshesFit = (parts: readonly unknown[], limits: PoffoComplexityLimits) => {
  let coordinates = 0
  let indices = 0
  for (const part of parts) {
    if (!isRecord(part) || !isRecord(part.mesh)) {
      return false
    }
    const count = entries(part.mesh.indices).length
    coordinates += entries(part.mesh.vertices).length
    indices += count
    if (
      count > limits.trianglesPerPart * INDICES_PER_TRIANGLE ||
      coordinates > limits.vertices * 2 ||
      indices > limits.indices
    ) {
      return false
    }
  }
  return true
}

const nestedSize = (values: unknown, fields: readonly string[]) =>
  entries(values).reduce<number>(
    (total, value) =>
      total +
      1 +
      (isRecord(value) ? fields.reduce((sum, field) => sum + entries(value[field]).length, 0) : 0),
    0,
  )

const parameterBindingsFit = (bindings: readonly unknown[], limits: PoffoComplexityLimits) => {
  if (bindings.length > (limits.parameterBindings ?? Infinity)) {
    return false
  }
  let keyformsRemaining = limits.parameterKeyforms ?? Infinity
  let valuesRemaining = limits.parameterDeformationValues ?? Infinity
  for (const binding of bindings) {
    if (!isRecord(binding)) {
      return false
    }
    const keyforms = entries(binding.keyforms)
    keyformsRemaining -= keyforms.length
    valuesRemaining -= nestedSize(binding.influences, ['points'])
    if (keyformsRemaining < 0 || valuesRemaining < 0) {
      return false
    }
    for (const keyform of keyforms) {
      if (!isRecord(keyform)) {
        return false
      }
      valuesRemaining -=
        entries(keyform.glue).length +
        entries(keyform.groups).length +
        nestedSize(keyform.parts, ['vertices', 'glue']) +
        nestedSize(keyform.deformers, ['controlPoints', 'curveHandles'])
      if (valuesRemaining < 0) {
        return false
      }
    }
  }
  return true
}

const motionsFit = (motions: readonly unknown[], limits: PoffoComplexityLimits) => {
  let eventsRemaining = limits.motionEvents?.count ?? Infinity
  let textRemaining = limits.motionEvents?.textUnits ?? Infinity
  let tracks = 0
  let keyframes = 0
  for (const motion of motions) {
    if (!isRecord(motion)) {
      return false
    }
    if (limits.motionEvents !== undefined) {
      const events = entries(motion.events)
      eventsRemaining -= events.length
      if (eventsRemaining < 0) {
        return false
      }
      for (const event of events) {
        textRemaining -= isRecord(event) ? textLength(event.value) : 0
        if (textRemaining < 0) {
          return false
        }
      }
    }
    const current = entries(motion.tracks)
    tracks += current.length
    if (tracks > limits.tracks) {
      return false
    }
    for (const track of current) {
      if (!isRecord(track)) {
        return false
      }
      keyframes += entries(track.keyframes).length
      if (keyframes > limits.keyframes) {
        return false
      }
    }
  }
  return true
}

const deformerShapesFit = (node: Record<string, unknown>, fits: (shape: unknown) => boolean) => {
  const {binding} = node
  return (
    fits(node) &&
    (binding === undefined ||
      (isRecord(binding) &&
        fits(binding.rest) &&
        entries(binding.steps).every(
          (step) =>
            isRecord(step) && fits(step.shape) && (step.rest === undefined || fits(step.rest)),
        )))
  )
}

const deformerPointBudget = ({
  perShape,
  total,
}: NonNullable<PoffoComplexityLimits['deformerPoints']>) => {
  let remaining = total
  return (shape: Record<string, unknown>) => {
    // This array supplies the runtime coordinates. The shape validator checks its dimensions.
    const points = entries(shape.controlPoints).length / COORDINATES_PER_POINT
    remaining -= points
    return points > 0 && points <= perShape && remaining >= 0
  }
}

const spatialMeshBudget = ({
  indices,
  sourceNodes,
  textUnits,
  vertices,
}: NonNullable<PoffoComplexityLimits['spatialMesh']>) => {
  let coordinatesRemaining = vertices * COORDINATES_PER_SPATIAL_VERTEX
  let indicesRemaining = indices
  let nodesRemaining = sourceNodes
  let textRemaining = textUnits
  const fitsGeometry = (value: Record<string, unknown>) => {
    coordinatesRemaining -= entries(value.vertices).length
    indicesRemaining -= entries(value.indices).length
    return coordinatesRemaining >= 0 && indicesRemaining >= 0
  }
  const fitsText = (units: number) => {
    textRemaining -= units
    return textRemaining >= 0
  }
  const fitsSourceNodes = (nodes: readonly unknown[], depth = 0): boolean => {
    nodesRemaining -= nodes.length
    return (
      nodesRemaining >= 0 &&
      depth <= PUPPET_SPATIAL_OBJECT_MAX_DEPTH &&
      nodes.every(
        (node) =>
          isRecord(node) &&
          fitsText(textLength(node.id) + textLength(node.name)) &&
          (node.kind !== 'mesh' || fitsGeometry(node)) &&
          (node.kind !== 'group' || fitsSourceNodes(entries(node.children), depth + 1)),
      )
    )
  }
  return (value: unknown) => {
    if (!isRecord(value) || !fitsGeometry(value) || !isRecord(value.source)) {
      return false
    }
    const {source} = value
    if (source.kind === 'imported') {
      return fitsText(textLength(source.name))
    }
    return fitsSourceNodes(
      entries(source.kind === 'generated' ? source.operations : source.objects),
    )
  }
}

const deformerShapeBudget = ({deformerPoints, spatialMesh}: PoffoComplexityLimits) => {
  const fitsPoints = deformerPoints && deformerPointBudget(deformerPoints)
  const fitsSpatialMesh = spatialMesh && spatialMeshBudget(spatialMesh)
  if (!fitsPoints && !fitsSpatialMesh) {
    return undefined
  }
  return (shape: unknown) =>
    isRecord(shape) &&
    (!fitsPoints || fitsPoints(shape)) &&
    (!fitsSpatialMesh || shape.spatialMesh === undefined || fitsSpatialMesh(shape.spatialMesh))
}

const visibilityBudget = ({
  ranges,
  textUnits,
}: NonNullable<PoffoComplexityLimits['visibility']>) => {
  let remaining = ranges
  let textRemaining = textUnits
  return (value: unknown) => {
    remaining -= entries(value).length
    if (remaining < 0 || !isParameterVisibility(value)) {
      return false
    }
    const seen = new Set<string>()
    for (const {maximum, minimum, parameterId, precision} of value ?? []) {
      textRemaining -= parameterId.length
      if (textRemaining < 0) {
        return false
      }
      const key = JSON.stringify([parameterId, minimum, maximum, precision === 'float32'])
      if (seen.has(key)) {
        return false
      }
      seen.add(key)
    }
    return true
  }
}

const skinningBudget = ({influences, weights}: NonNullable<PoffoComplexityLimits['skinning']>) => {
  let influencesRemaining = influences
  let weightsRemaining = weights
  return (value: unknown) => {
    if (!isRecord(value) || !Array.isArray(value.influences)) {
      return false
    }
    influencesRemaining -= value.influences.length
    return (
      influencesRemaining >= 0 &&
      value.influences.every((influence: unknown) => {
        if (!isRecord(influence) || !Array.isArray(influence.weights)) {
          return false
        }
        weightsRemaining -= influence.weights.length
        return weightsRemaining >= 0
      })
    )
  }
}

const sceneNodeBudget = (limits: PoffoComplexityLimits) => {
  const fitsDeformerShape = deformerShapeBudget(limits)
  const fitsSkinning = limits.skinning && skinningBudget(limits.skinning)
  const fitsVisibility = limits.visibility && visibilityBudget(limits.visibility)
  return (node: Record<string, unknown>) =>
    (!fitsVisibility ||
      node.parameterVisibility === undefined ||
      fitsVisibility(node.parameterVisibility)) &&
    (node.kind !== 'part' ||
      !fitsSkinning ||
      node.skinning === undefined ||
      fitsSkinning(node.skinning)) &&
    (node.kind !== 'deformer' || !fitsDeformerShape || deformerShapesFit(node, fitsDeformerShape))
}

const sceneFits = (scene: unknown, limits: PoffoComplexityLimits) => {
  const roots = isRecord(scene) ? entries(scene.roots) : []
  if (roots.length > limits.sceneNodes) {
    return false
  }
  const nodes = roots.map((node) => ({depth: 1, node}))
  const fitsNode = sceneNodeBudget(limits)
  let offscreenLayers = 0
  for (const {node, depth} of nodes) {
    if (!isRecord(node) || depth > limits.sceneDepth || !fitsNode(node)) {
      return false
    }
    if (node.kind === 'group' && isRecord(node.properties) && node.properties.offscreen === true) {
      offscreenLayers += 1
      if (offscreenLayers > limits.offscreenLayers) {
        return false
      }
    }
    const children = entries(node.children)
    if (nodes.length + children.length > limits.sceneNodes) {
      return false
    }
    for (const child of children) {
      nodes.push({depth: depth + 1, node: child})
    }
  }
  return true
}

const glueFits = (
  connections: readonly unknown[],
  parts: readonly unknown[],
  limits: PoffoComplexityLimits['glue'],
) => {
  if (!limits || connections.length === 0) {
    return true
  }
  if (connections.length > limits.connections) {
    return false
  }
  const vertices = new Map<unknown, number>()
  for (const part of parts) {
    if (isRecord(part) && isRecord(part.mesh)) {
      vertices.set(part.id, entries(part.mesh.vertices).length / COORDINATES_PER_POINT)
    }
  }
  let textRemaining = limits.textUnits
  let visitsRemaining = limits.vertexVisits
  for (const connection of connections) {
    if (!isRecord(connection) || !isRecord(connection.first) || !isRecord(connection.second)) {
      return false
    }
    const {first, mode, second} = connection
    textRemaining -=
      textLength(connection.id) + textLength(first.partId) + textLength(second.partId)
    if (mode === 'translate' || mode === 'rigid') {
      const moved =
        (vertices.get(first.partId) ?? 0) +
        ('edge' in second ? 0 : (vertices.get(second.partId) ?? 0))
      visitsRemaining -= mode === 'rigid' ? moved * 2 : moved
    } else {
      visitsRemaining -= 2
    }
    if (textRemaining < 0 || visitsRemaining < 0) {
      return false
    }
  }
  return true
}

const physicsFits = (physics: unknown, limits: PoffoComplexityLimits['physics']) => {
  if (!limits || !isRecord(physics)) {
    return true
  }
  const chains = entries(physics.chains)
  let pendulums = entries(physics.pendulums).length
  if (chains.length > limits.chains || pendulums > limits.pendulums) {
    return false
  }
  let inputs = 0
  let outputs = 0
  for (const chain of chains) {
    if (!isRecord(chain)) {
      return false
    }
    pendulums += entries(chain.pendulums).length
    inputs += entries(chain.inputs).length
    outputs += entries(chain.outputs).length
    if (pendulums > limits.pendulums || inputs > limits.inputs || outputs > limits.outputs) {
      return false
    }
  }
  return true
}

const layerOrderFits = (
  rules: readonly unknown[],
  parts: number,
  parameters: number,
  limits: PoffoComplexityLimits['layerOrder'],
) => {
  if (!limits) {
    return true
  }
  if (rules.length > limits.rules) {
    return false
  }
  let partReferences = 0
  let parameterReferences = 0
  for (const rule of rules) {
    if (!isRecord(rule) || !isRecord(rule.when)) {
      return false
    }
    partReferences += entries(rule.partIds).length + 1
    parameterReferences += entries(rule.when.parameterIds).length
    if (
      partReferences > limits.partReferences ||
      parameterReferences > limits.parameterReferences
    ) {
      return false
    }
  }
  // A matching rule visits the ordered parts three times. Each condition can scan all parameters.
  const visits =
    rules.length * parts * LAYER_RULE_PART_PASSES +
    partReferences +
    parameterReferences * parameters
  return visits <= limits.visits
}

/** Checks work budgets before normalizing and validating document contents. */
export const complexityFits = (value: unknown, limits: PoffoComplexityLimits) => {
  if (
    !isRecord(value) ||
    (limits.structure !== undefined && !documentStructureFits(value, limits.structure))
  ) {
    return false
  }
  const parts = entries(value.parts)
  const motions = entries(value.motions)
  const parameters = entries(value.parameters)
  return (
    parts.length <= limits.parts &&
    parameters.length <= limits.parameters &&
    parameterOptionsFit(parameters, limits) &&
    physicsFits(value.physics, limits.physics) &&
    layerOrderFits(
      entries(value.layerOrderRules),
      parts.length,
      parameters.length,
      limits.layerOrder,
    ) &&
    parameterGroupsFit(entries(value.parameterGroups), limits) &&
    expressionsFit(entries(value.expressions), limits) &&
    hitAreasFit(entries(value.hitAreas), limits) &&
    motions.length <= limits.motions &&
    psdSourcesFit(parts, limits.psdSource) &&
    meshesFit(parts, limits) &&
    glueFits(entries(value.glue), parts, limits.glue) &&
    parameterBindingsFit(entries(value.parameterBindings), limits) &&
    motionsFit(motions, limits) &&
    sceneFits(value.scene, limits)
  )
}
