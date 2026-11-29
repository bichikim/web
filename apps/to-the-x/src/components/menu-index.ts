interface MenuRectangle {
  readonly left: number
  readonly top: number
  readonly width: number
}
const ROW_TOLERANCE = 1
const DIRECTIONS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
}
export const menuIndex = (
  rectangles: readonly MenuRectangle[],
  current: number,
  key: string,
): number | null => {
  const direction = DIRECTIONS[key]
  const origin = rectangles[current]
  if (direction === undefined || origin === undefined) {
    return null
  }
  const center = origin.left + origin.width / 2
  const candidates = rectangles
    .map((rectangle, index) => ({
      horizontal: rectangle.left + rectangle.width / 2 - center,
      index,
      vertical: rectangle.top - origin.top,
    }))
    .filter((item) =>
      direction[0] === 0
        ? item.vertical * direction[1] > ROW_TOLERANCE
        : Math.abs(item.vertical) < ROW_TOLERANCE && item.horizontal * direction[0] > 0,
    )
  candidates.sort((first, second) =>
    direction[0] === 0
      ? Math.abs(first.vertical) - Math.abs(second.vertical) ||
        Math.abs(first.horizontal) - Math.abs(second.horizontal)
      : Math.abs(first.horizontal) - Math.abs(second.horizontal),
  )
  return candidates[0]?.index ?? current
}
