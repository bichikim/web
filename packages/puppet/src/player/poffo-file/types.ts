export interface PoffoAsset {
  readonly prefix: string
  readonly bytes: Uint8Array<ArrayBuffer>
}

export interface PoffoDecodeLimits {
  readonly sectionBytes: number
  readonly totalBytes: number
  readonly masks?: PoffoMaskLimits
  readonly complexity?: PoffoComplexityLimits
  /** When set, Blob imports require embedded WAV motion sounds. */
  readonly sound?: PoffoSoundLimits
  /** When set, Blob imports require embedded PNG or static WebP textures. */
  readonly texture?: PoffoTextureLimits
}

export interface PoffoMaskLimits {
  readonly depth: number
  /** Expanded mask source references across all parts and offscreen groups. */
  readonly sources: number
  readonly viewportEdge?: number
}

export interface PoffoComplexityLimits {
  /** Total objects and arrays, nested container depth, and total properties and array slots. */
  readonly structure?: {
    readonly containers: number
    readonly depth: number
    readonly entries: number
    /** UTF-16 code units in property names and strings outside referenced embedded media. */
    readonly textUnits?: number
  }
  readonly parts: number
  /** Aggregate PSD path segments and UTF-16 code units in source paths, IDs and file names. */
  readonly psdSource?: {readonly pathEntries: number; readonly textUnits: number}
  readonly parameters: number
  /** Total discrete options across all parameters. */
  readonly parameterOptions?: number
  /** Total UTF-16 code units in discrete option labels. */
  readonly parameterOptionTextUnits?: number
  /** Total parameter groups, including nested groups. Omit to skip this limit. */
  readonly parameterGroups?: number
  /** Total UTF-16 code units in group IDs, labels and parent IDs. Omit to skip this limit. */
  readonly parameterGroupTextUnits?: number
  readonly parameterBindings?: number
  readonly parameterKeyforms?: number
  /** Nested samples and variable-length deformation arrays across parameter bindings. */
  readonly parameterDeformationValues?: number
  /** Total expression presets. Omit to skip this limit. */
  readonly expressions?: number
  /** Total parameter entries across all expression presets. Omit to skip this limit. */
  readonly expressionParameters?: number
  /** Total UTF-16 code units in preset IDs, names and parameter references. Omit to skip this limit. */
  readonly expressionTextUnits?: number
  /** Total hit areas. Omit to skip this limit. */
  readonly hitAreas?: number
  /** Total part references across hit areas. Omit to skip this limit. */
  readonly hitAreaPartReferences?: number
  /** Total UTF-16 code units in hit area IDs and part references. Omit to skip this limit. */
  readonly hitAreaTextUnits?: number
  readonly vertices: number
  readonly indices: number
  readonly trianglesPerPart: number
  readonly motions: number
  /** Event count and UTF-16 code units in event values across all motions. */
  readonly motionEvents?: {readonly count: number; readonly textUnits: number}
  readonly tracks: number
  readonly keyframes: number
  readonly sceneNodes: number
  readonly sceneDepth: number
  readonly offscreenLayers: number
  /** Scene visibility ranges and UTF-16 code units in their parameter IDs. */
  readonly visibility?: {readonly ranges: number; readonly textUnits: number}
  readonly glue?: {
    readonly connections: number
    /** Total UTF-16 code units in connection and endpoint IDs. */
    readonly textUnits: number
    /** Bounds whole-part translations and rotations across all connections. */
    readonly vertexVisits: number
  }
  /** Control points in scene deformers and their binding shapes. */
  readonly deformerPoints?: {
    readonly perShape: number
    readonly total: number
  }
  /** Total influence records and per-vertex weight entries across skinned scene parts. */
  readonly skinning?: {readonly influences: number; readonly weights: number}
  readonly spatialMesh?: {
    /** Aggregate geometry in the rendered mesh and authored mesh objects. */
    readonly vertices: number
    readonly indices: number
    /** Total generated operations and authored objects, including group descendants. */
    readonly sourceNodes: number
    /** Total UTF-16 code units in source names and identifiers. */
    readonly textUnits: number
  }
  readonly physics?: {
    readonly chains: number
    readonly inputs: number
    readonly outputs: number
    /** Total standalone and chain pendulums. */
    readonly pendulums: number
  }
  readonly layerOrder?: {
    readonly rules: number
    /** Includes each rule's anchor part. */
    readonly partReferences: number
    readonly parameterReferences: number
    /** Worst-case part and parameter visits per render plan. */
    readonly visits: number
  }
}

export interface PoffoSoundLimits {
  readonly assetBytes: number
  /** Total WAV bytes for distinct motion sound sources. */
  readonly totalBytes: number
}

export interface PoffoTextureLimits {
  readonly edge: number
  /** Total decoded pixels for distinct texture sources. */
  readonly pixels: number
}

export interface EncodedValue {
  readonly parts: ReadonlyArray<Uint8Array<ArrayBuffer>>
  readonly byteLength: number
  readonly assets: ReadonlyArray<PoffoAsset>
  readonly version: PoffoVersion
}

export type PoffoCodec = 0 | 1

/** Produces standard Brotli bytes and propagates stream cancellation to the source. */
export type PoffoCompressor = (
  source: ReadableStream<Uint8Array<ArrayBuffer>>,
) => Promise<ReadableStream<Uint8Array<ArrayBuffer>>>

export interface PoffoAssetEntry {
  readonly prefix: string
  readonly codec: PoffoCodec
  readonly encodedLength: number
  readonly decodedLength: number
  readonly sha256: string
}

export interface PoffoHeader {
  readonly indexHash: Uint8Array<ArrayBuffer>
  readonly indexLength: number
  readonly codec: PoffoCodec
  readonly encodedLength: number
  readonly decodedLength: number
  readonly assetCount: number
  readonly version: PoffoVersion
}
export type PoffoVersion = 1 | 2
