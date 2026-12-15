import { expect, test } from 'vitest'
import { corners, type Quad } from '../src/core/region.js'
import { transformQuad } from '../src/element/transform.js'

const box = corners({ x: 0, y: 0, width: 100, height: 60 })

function expectPoints(actual: Quad, expected: Quad) {
  actual.forEach(([x, y], i) => {
    expect(x).toBeCloseTo(expected[i][0])
    expect(y).toBeCloseTo(expected[i][1])
  })
}

test('translates all corners by the drag delta, with optional axis constraint', () => {
  expect(transformQuad(box, 'inside', [40, 20], [65, 5])).toEqual([[25, -15], [125, -15], [125, 45], [25, 45]])
  expect(transformQuad(box, 'inside', [40, 20], [65, 5], { constrain: true })).toEqual([[25, 0], [125, 0], [125, 60], [25, 60]])
  expect(transformQuad(box, 'inside', [40, 20], [50, 65], { constrain: true })).toEqual([[0, 45], [100, 45], [100, 105], [0, 105]])
  expect(transformQuad(box, 'inside', [40, 20], [40, 20])).toBe(box)
})

test('scales corners proportionally by default and across both axes with Shift', () => {
  expectPoints(transformQuad(box, 4, [100, 60], [150, 90]), [[0, 0], [150, 0], [150, 90], [0, 90]])
  expectPoints(transformQuad(box, 4, [102, 63], [152, 83], { constrain: true }), [[0, 0], [150, 0], [150, 80], [0, 80]])
})

test('anchors edge scaling at the opposite midpoint and scales both axes by default', () => {
  expectPoints(transformQuad(box, 3, [100, 30], [150, 50]), [[0, -15], [150, -15], [150, 75], [0, 75]])
  expectPoints(transformQuad(box, 3, [100, 30], [150, 50], { constrain: true }), [[0, 0], [150, 0], [150, 60], [0, 60]])
})

test('rotates about the center and snaps constrained rotations to 45 degrees', () => {
  expectPoints(transformQuad(box, 'outside', [200, 30], [50, 180]), [[80, -20], [80, 80], [20, 80], [20, -20]])
  const radians = Math.PI / 4
  const angle = Math.PI / 6
  const end = [50 + 150 * Math.cos(angle), 30 + 150 * Math.sin(angle)] as const
  const snapped = transformQuad(box, 'outside', [200, 30], [...end], { constrain: true })
  expect(snapped[0][0]).toBeCloseTo(50 - 50 * Math.cos(radians) + 30 * Math.sin(radians))
  expect(snapped[0][1]).toBeCloseTo(30 - 50 * Math.sin(radians) - 30 * Math.cos(radians))
})

test('scales a rotated quad along its local axes', () => {
  const rotated = transformQuad(box, 'outside', [200, 30], [50, 180])
  expectPoints(transformQuad(rotated, 3, [80, 30], [80, 50], { constrain: true }),
    [[80, -20], [80, 100], [20, 100], [20, -20]])
})

test('warps only the dragged corner or the two vertices of a dragged edge', () => {
  expect(transformQuad(box, 2, [100, 0], [90, 12], { warp: true })).toEqual([[0, 0], [90, 12], [100, 60], [0, 60]])
  expect(transformQuad(box, 3, [100, 30], [130, 50], { warp: true })).toEqual([[0, 0], [130, 20], [130, 80], [0, 60]])
  expect(transformQuad(box, 2, [100, 0], [90, 12], { warp: true, constrain: true })).toEqual([[0, 0], [100, 12], [100, 60], [0, 60]])
  expect(box).toEqual([[0, 0], [100, 0], [100, 60], [0, 60]])
})

test.each([2, 3])('keeps the mask convex when warp handle %i crosses the opposite side', handle => {
  const quad = transformQuad(box, handle, [100, 0], [-100, 100], { warp: true })
  expect(quad[1][0]).toBeLessThan(box[1][0])
  for (let i = 0; i < quad.length; i++) {
    const [ax, ay] = quad[i], [bx, by] = quad[(i + 1) % 4], [cx, cy] = quad[(i + 2) % 4]
    expect((bx - ax) * (cy - by) - (by - ay) * (cx - bx)).toBeGreaterThan(0)
  }
})
