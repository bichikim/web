export interface SemanticModelAsset {
  readonly path: string
  readonly sha256: string
  readonly size: number
}

export interface SemanticModelSource {
  readonly modelPath: string
  readonly runtimePath?: string
  readonly compactAssets?: readonly SemanticModelAsset[]
}

export interface SemanticRequest extends SemanticModelSource {
  readonly id: number
  readonly texts: readonly string[]
}
export type SemanticReply =
  | {
      readonly id: number
      readonly type: 'vectors'
      readonly vectors: readonly (readonly number[])[]
    }
  | {readonly id: number; readonly type: 'error'; readonly message: string}
