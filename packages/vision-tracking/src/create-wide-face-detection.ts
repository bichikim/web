interface FaceBox {
  readonly height: number
  readonly originX: number
  readonly originY: number
  readonly width: number
}

export type FindFace = (frame: ImageBitmap, timestamp: number) => FaceBox | null

const WIDE_SCAN_INTERVAL = 250
const PRIMARY_RECHECK_INTERVAL = 1000

export const createWideFaceDetection = (
  primary: FindFace,
  loadWide: () => Promise<FindFace>,
): FindFace => {
  let loading: Promise<void> | undefined
  let wide: FindFace | undefined
  let followWideUntil = -Infinity
  let nextWideScan = -Infinity
  const reportWideFailure = (cause: unknown) => {
    wide = undefined
    console.warn('Wide face detector unavailable', cause)
  }
  const scanWide: FindFace = (frame, timestamp) => {
    try {
      return wide?.(frame, timestamp) ?? null
    } catch (cause) {
      reportWideFailure(cause)
      return null
    }
  }
  return (frame, timestamp) => {
    if (wide !== undefined && timestamp < followWideUntil) {
      const face = scanWide(frame, timestamp)
      if (face === null) {
        followWideUntil = -Infinity
      }
      return face
    }
    const face = primary(frame, timestamp)
    if (face !== null) {
      return face
    }
    if (wide === undefined) {
      loading ??= loadWide().then((find) => {
        wide = find
      }, reportWideFailure)
      return null
    }
    if (timestamp < nextWideScan) {
      return null
    }
    nextWideScan = timestamp + WIDE_SCAN_INTERVAL
    const extended = scanWide(frame, timestamp)
    if (extended !== null) {
      followWideUntil = timestamp + PRIMARY_RECHECK_INTERVAL
    }
    return extended
  }
}
