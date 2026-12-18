import type {PoffoDecodeLimits} from '@winter-love/puppet/player'

const characterDocumentLimits = {
  complexity: {
    deformerPoints: {perShape: 16_384, total: 65_536},
    expressionParameters: 16_384,
    expressions: 256,
    expressionTextUnits: 524_288,
    glue: {connections: 16_384, textUnits: 1_048_576, vertexVisits: 262_144},
    hitAreaPartReferences: 8192,
    hitAreas: 512,
    hitAreaTextUnits: 262_144,
    indices: 360_000,
    keyframes: 100_000,
    layerOrder: {parameterReferences: 4096, partReferences: 8192, rules: 128, visits: 524_288},
    motionEvents: {count: 4096, textUnits: 65_536},
    motions: 256,
    offscreenLayers: 64,
    parameterBindings: 4096,
    parameterDeformationValues: 1_500_000,
    parameterGroups: 1024,
    parameterGroupTextUnits: 262_144,
    parameterKeyforms: 50_000,
    parameterOptions: 8192,
    parameterOptionTextUnits: 262_144,
    parameters: 2048,
    parts: 2048,
    physics: {chains: 256, inputs: 4096, outputs: 4096, pendulums: 4096},
    psdSource: {pathEntries: 32_768, textUnits: 1_048_576},
    sceneDepth: 48,
    sceneNodes: 6144,
    skinning: {influences: 1024, weights: 65_536},
    spatialMesh: {indices: 360_000, sourceNodes: 1024, textUnits: 262_144, vertices: 120_000},
    tracks: 4096,
    trianglesPerPart: 4096,
    vertices: 120_000,
    visibility: {ranges: 2048, textUnits: 131_072},
  },
  masks: {depth: 12, sources: 4096, viewportEdge: 16_384},
  sectionBytes: 50_331_648,
  sound: {assetBytes: 4_194_304, totalBytes: 8_388_608},
  texture: {edge: 4096, pixels: 33_554_432},
  totalBytes: 67_108_864,
} satisfies PoffoDecodeLimits

export const COMPANION_DOCUMENT_LIMITS: PoffoDecodeLimits = {
  ...characterDocumentLimits,
  complexity: {
    ...characterDocumentLimits.complexity,
    structure: {containers: 262_144, depth: 128, entries: 4_194_304, textUnits: 8_388_608},
  },
}

export const BUNDLED_CHARACTER_LIMITS = {
  ...characterDocumentLimits,
  complexity: {
    ...characterDocumentLimits.complexity,
    deformerPoints: {...characterDocumentLimits.complexity.deformerPoints, total: 1_048_576},
    glue: {...characterDocumentLimits.complexity.glue, connections: 65_536, textUnits: 6_291_456},
    parameterBindings: 6144,
    parameterDeformationValues: 20_000_000,
  },
  texture: {edge: 4096, pixels: 58_720_256},
}
