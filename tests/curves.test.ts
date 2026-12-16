import { expect, test } from 'vitest'
import { curveSegments, curveValue, maxCurvePoints } from '../src/core/curves.js'

test('keeps five-sample curves piecewise linear at the original quarter inputs', () => {
  const curve = [15, 90, 30, 100, 0]
  expect([-1, 0, 0.125, 0.25, 0.3125, 0.5, 0.625, 0.75, 0.9375, 1, 2].map(x => curveValue(curve, x)))
    .toEqual([0.15, 0.15, 0.525, 0.9, 0.75, 0.3, 0.65, 1, 0.25, 0, 0])
})

test('uses a straight response for two smooth endpoints', () => {
  const points = [0, 85, 100, 15]
  expect(curveSegments(points)).toEqual([[50, 50, 100, 15]])
  expect([-1, 0, 0.2, 0.5, 0.8, 1, 2].map(x => curveValue(points, x)))
    .toEqual([0.85, 0.85, 0.71, 0.5, 0.29, 0.15, 0.15])
})

test('joins the graph quadratics at interior midpoints and evaluates the same path', () => {
  const points = [0, 20, 20, 100, 60, 0, 100, 70]
  const segments = curveSegments(points)
  expect(segments).toEqual([[20, 100, 40, 50], [60, 0, 100, 70]])
  let [startX, startY] = points
  for (const [controlX, controlY, endX, endY] of segments) {
    for (let step = 0; step <= 32; step++) {
      const t = step / 32
      const x = (1 - t) ** 2 * startX + 2 * (1 - t) * t * controlX + t ** 2 * endX
      const y = (1 - t) ** 2 * startY + 2 * (1 - t) * t * controlY + t ** 2 * endY
      expect(curveValue(points, x / 100)).toBeCloseTo(y / 100, 12)
    }
    startX = endX
    startY = endY
  }
  const edge = curveValue(points, 0.4)
  const step = 1e-7
  expect((edge - curveValue(points, 0.4 - step)) / step).toBeCloseTo(-2.5, 5)
  expect((curveValue(points, 0.4 + step) - edge) / step).toBeCloseTo(-2.5, 5)
})

test('stays finite with nearly coincident horizontal controls', () => {
  const spacing = Number.EPSILON * 32
  const points = [0, 20, 50, 0, 50 + spacing, 100, 50 + 2 * spacing, 50, 100, 70]
  for (const x of [0.5 - Number.EPSILON, 0.5, 0.5 + Number.EPSILON]) {
    const output = curveValue(points, x)
    expect(output).toBeGreaterThanOrEqual(0)
    expect(output).toBeLessThanOrEqual(1)
  }
})

test('finds the right segment with the full number of unevenly spaced points', () => {
  const points = Array.from({ length: maxCurvePoints }, (_, index) => {
    const x = 100 * (index / (maxCurvePoints - 1)) ** 2
    return [x, 100 - x]
  }).flat()
  expect(curveSegments(points)).toHaveLength(maxCurvePoints - 2)
  for (let index = 0; index <= 100; index++) {
    expect(curveValue(points, index / 100)).toBeCloseTo(1 - index / 100, 13)
  }
})
