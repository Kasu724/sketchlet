export const maxCurvePoints = 256
export const legacyCurveSamples = 5

function segmentEnd(curve: readonly number[], control: number, axis: number): number {
  const next = curve[control + 2 + axis]
  return control + 4 === curve.length ? next : (curve[control + axis] + next) / 2
}

/** Starting at the first point, draw one quadratic per interior control. */
export function curveSegments(points: readonly number[]): [number, number, number, number][] {
  if (points.length === 4) {
    const [x0, y0, x1, y1] = points
    return [[(x0 + x1) / 2, (y0 + y1) / 2, x1, y1]]
  }
  const segments: [number, number, number, number][] = []
  for (let control = 2; control < points.length - 2; control += 2) {
    segments.push([points[control], points[control + 1], segmentEnd(points, control, 0), segmentEnd(points, control, 1)])
  }
  return segments
}

function lerp(start: number, end: number, weight: number): number {
  return start + (end - start) * weight
}

export function curveValue(curve: readonly number[], input: number): number {
  const x = input > 0 ? Math.min(input, 1) : 0
  if (curve.length === legacyCurveSamples) {
    const position = 4 * x
    const index = Math.min(3, Math.floor(position))
    return lerp(curve[index], curve[index + 1], position - index) / 100
  }
  if (x === 0) return curve[1] / 100
  if (x === 1) return curve[curve.length - 1] / 100
  if (curve.length === 4) return lerp(curve[1], curve[3], x) / 100

  const target = x * 100
  // Find the first segment ending at or after the input without building path arrays for each dab.
  let first = 1
  let last = curve.length / 2 - 2
  while (first < last) {
    const middle = Math.floor((first + last) / 2)
    if (target <= segmentEnd(curve, middle * 2, 0)) last = middle
    else first = middle + 1
  }

  const control = first * 2
  const startX = control === 2 ? curve[0] : segmentEnd(curve, control - 2, 0)
  const startY = control === 2 ? curve[1] : segmentEnd(curve, control - 2, 1)
  const endX = segmentEnd(curve, control, 0)
  const endY = segmentEnd(curve, control, 1)
  if (target <= startX) return startY / 100
  if (target >= endX) return endY / 100

  // Invert the quadratic with normalized X coordinates to keep tiny segments stable.
  const u = (target - startX) / (endX - startX)
  const c = (curve[control] - startX) / (endX - startX)
  const t = u / (c + Math.sqrt(c ** 2 * (1 - u) + (1 - c) ** 2 * u))
  const controlY = curve[control + 1]
  return lerp(lerp(startY, controlY, t), lerp(controlY, endY, t), t) / 100
}
