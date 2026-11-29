const dimensions = {point: 2, triangle: 3}
const epsilon = 1e-7

export const locate = (coordinates, indices, [x, y]) => {
  for (let offset = 0; offset < indices.length; offset += dimensions.triangle) {
    const triangle = indices.slice(offset, offset + dimensions.triangle)
    const [first, second, third] = triangle.map((id) =>
      coordinates.slice(id * dimensions.point, (id + 1) * dimensions.point),
    )
    const area =
      (second[0] - first[0]) * (third[1] - first[1]) -
      (second[1] - first[1]) * (third[0] - first[0])
    if (Math.abs(area) > epsilon) {
      const secondWeight =
        ((x - first[0]) * (third[1] - first[1]) - (y - first[1]) * (third[0] - first[0])) / area
      const thirdWeight =
        ((second[0] - first[0]) * (y - first[1]) - (second[1] - first[1]) * (x - first[0])) / area
      const weights = [1 - secondWeight - thirdWeight, secondWeight, thirdWeight]
      if (weights.every((value) => value >= -epsilon)) {
        return {triangle, weights}
      }
    }
  }
  throw new Error('Material probe is outside the mesh')
}

export const pointAt = (coordinates, location) =>
  [0, 1].map((axis) =>
    location.triangle.reduce(
      (sum, id, index) => sum + coordinates[id * dimensions.point + axis] * location.weights[index],
      0,
    ),
  )

export const section = (part, points, y) => {
  const intersections = (part.mesh.boundaryLoops ?? []).flatMap((loop) =>
    loop.flatMap((id, index) => {
      const first = id * dimensions.point
      const second = loop[(index + 1) % loop.length] * dimensions.point
      const firstY = points[first + 1]
      const secondY = points[second + 1]
      if ((firstY <= y && secondY > y) || (secondY <= y && firstY > y)) {
        return [
          points[first] + ((points[second] - points[first]) * (y - firstY)) / (secondY - firstY),
        ]
      }
      return []
    }),
  )
  return {left: Math.min(...intersections), right: Math.max(...intersections)}
}

export const materialTrace = (part, points, y, fractions) => {
  const {left, right} = section(part, points, y)
  return {
    locations: fractions.map((fraction) =>
      locate(points, part.mesh.indices, [left + (right - left) * fraction, y]),
    ),
    width: right - left,
  }
}

export const residuals = (points) => {
  const [first] = points
  const last = points.at(-1)
  return points.map((point, index) =>
    point.map(
      (value, axis) =>
        value - first[axis] - ((last[axis] - first[axis]) * index) / (points.length - 1),
    ),
  )
}
