export interface VerificationConfig {
  /** Directory containing the candidate model and its saved identity. */
  readonly root: string
  /** Evidence directory; the report is created here without overwriting an existing report. */
  readonly output: string
  /** JSON file containing the requested capture poses, in capture order. */
  readonly cases: string
  /** JSON file containing the baseline presentation measurement. */
  readonly reference: string
}

export interface ModelIdentity {
  readonly label: string
  readonly sha256: string
}

export interface FrameMetrics {
  readonly duration: number
  readonly presented: ReadonlyArray<ReadonlyArray<unknown>>
}

export interface BenchmarkEvidence extends FrameMetrics {
  readonly files: ReadonlyArray<ModelIdentity>
  readonly buffering: ReadonlyArray<{readonly status: string}>
}

export interface PoseEvidence {
  readonly values: Readonly<Record<string, number>>
  readonly view: string
}

export interface CaptureEvidence extends PoseEvidence {
  readonly path: string
}

export interface ParityEvidence {
  readonly poses: number
  readonly rows: ReadonlyArray<{
    readonly actualEqual: boolean
    readonly maximumChannelDelta: number
    readonly path: string
  }>
}

export interface PlaybackSample {
  readonly actual: ReadonlyArray<Readonly<Record<string, number>>>
  readonly elapsed: number
  readonly hash?: number | string
}

export interface PlaybackEvidence {
  readonly files: ReadonlyArray<ModelIdentity>
  readonly samples: ReadonlyArray<PlaybackSample>
}

/** Parsed evidence plus the candidate hash computed by the file adapter. */
export interface VerificationEvidence {
  readonly before: FrameMetrics
  readonly captures: ReadonlyArray<ModelIdentity>
  readonly cases: ReadonlyArray<PoseEvidence>
  readonly current: BenchmarkEvidence
  readonly frames: ReadonlyArray<CaptureEvidence>
  readonly identity: {readonly nativeSha256: string}
  readonly modelSha256: string
  readonly parity: ParityEvidence
  readonly playback: PlaybackEvidence
}

export interface VerificationReport {
  readonly allWorkers: boolean
  readonly baselineFps: ReadonlyArray<number>
  readonly compositedFps: ReadonlyArray<number>
  readonly exactPoses: boolean
  readonly modelSha256: string
  readonly playback: {
    readonly distinctPixels: number
    readonly duration: number
    readonly lastCloth: number
    readonly peakCloth: number
    readonly samples: number
  }
  readonly poses: number
}
