export interface TrackingPoint {
  readonly x: number
  readonly y: number
  readonly z?: number
}
export interface FacePose {
  readonly head: TrackingPoint
  readonly eyes: TrackingPoint
}
export interface FacePosition extends TrackingPoint {
  /** Independently detected shoulder yaw; missing or null returns only the body to neutral. */
  readonly body?: TrackingPoint | null
  readonly pose?: FacePose | null
  readonly detected?: boolean
}
