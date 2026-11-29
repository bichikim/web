export interface SurfacePoint {
  readonly x: number
  readonly y: number
}
export interface SurfaceSource extends SurfacePoint {
  readonly luminosity: number
}
const DIRECTION_FALLOFF = 3
/** Visual light direction from the displayed stars; never affects physical or economic state. */
export const surfaceLight = (
  position: SurfacePoint,
  sources: readonly SurfaceSource[],
): SurfacePoint | null => {
  const direction = sources.reduce(
    (sum, source) => {
      const x = source.x - position.x
      const y = source.y - position.y
      const distance = Math.hypot(x, y)
      const weight =
        distance > 0 ? Math.max(0, source.luminosity) / distance ** DIRECTION_FALLOFF : 0
      return {x: sum.x + x * weight, y: sum.y + y * weight}
    },
    {x: 0, y: 0},
  )
  const length = Math.hypot(direction.x, direction.y)
  return length > 0 ? {x: direction.x / length, y: direction.y / length} : null
}
