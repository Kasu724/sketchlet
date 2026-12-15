import { expect, test } from 'vitest'
import { surface } from '../src/contract.js'
import { corners, type Box, type Quad } from '../src/core/region.js'
import { warpMask } from '../src/core/warp.js'

const index = (x: number, y: number) => y * surface.width + x

function maskOf(box: Box, coverage = 255): Uint8Array {
  const mask = new Uint8Array(surface.width * surface.height)
  for (let y = box.y; y < box.y + box.height; y++) {
    mask.fill(coverage, index(box.x, y), index(box.x + box.width, y))
  }
  return mask
}

test('identity and folded transforms preserve an independent copy of the mask', () => {
  const box = { x: 12, y: 15, width: 4, height: 6 }
  const mask = maskOf(box, 192)
  const original = corners(box)
  const [first, second, third, fourth] = original
  for (const quad of [original, [first, third, second, fourth], [first, first, fourth, fourth]] as Quad[]) {
    const result = warpMask(mask, box, quad)
    expect(result).not.toBe(mask)
    expect(result[index(12, 15)]).toBe(192)
    expect(result[index(15, 20)]).toBe(192)
    expect(result.some((value, pixel) => value !== mask[pixel])).toBe(false)
  }
})

test('integer translation preserves coverage and clips a move past the surface edge', () => {
  const box = { x: 13, y: 15, width: 4, height: 2 }
  const mask = maskOf(box)
  mask[index(13, 15)] = 42
  const result = warpMask(mask, box, corners({ ...box, x: -1, y: 899 }))
  expect(result[index(0, 899)]).toBe(255)
  expect(result[index(2, 899)]).toBe(255)
  expect(result[index(3, 899)]).toBe(0)
  expect(result[index(13, 15)]).toBe(0)
  expect(mask[index(13, 15)]).toBe(42)
  expect(result.filter(Boolean)).toHaveLength(3)
  const moved = warpMask(mask, box, corners({ ...box, x: 1300 }))
  expect(moved.some(Boolean)).toBe(false)
})

test('fractional translation splits coverage between adjacent texels', () => {
  const box = { x: 10, y: 20, width: 1, height: 1 }
  const result = warpMask(maskOf(box), box, corners({ ...box, x: 10.25 }))
  expect(result[index(10, 20)]).toBe(191)
  expect(result[index(11, 20)]).toBe(64)
  expect(result.filter(Boolean)).toHaveLength(2)
})

test('magnification preserves a crisp boundary and interpolates the interior', () => {
  const box = { x: 20, y: 20, width: 2, height: 1 }
  const mask = maskOf(box)
  mask[index(21, 20)] = 127
  const result = warpMask(mask, box, corners({ x: 50, y: 50, width: 8, height: 4 }))
  expect(result[index(49, 50)]).toBe(0)
  expect(result[index(50, 50)]).toBe(255)
  expect(result[index(53, 50)]).toBe(207)
  expect(result[index(57, 53)]).toBe(127)
  expect(result[index(58, 53)]).toBe(0)
})

test('rotation and reflection both map source texels to the correct corners', () => {
  const box = { x: 3, y: 7, width: 5, height: 4 }
  const mask = maskOf(box)
  mask[index(3, 7)] = 100
  mask[index(7, 10)] = 150
  const rotated = warpMask(mask, box, [[40, 50], [40, 55], [36, 55], [36, 50]])
  expect(rotated[index(39, 50)]).toBe(100)
  expect(rotated[index(36, 54)]).toBe(150)
  expect(rotated.filter(Boolean)).toHaveLength(20)
  const reflected = warpMask(mask, box, [[40, 50], [35, 50], [35, 54], [40, 54]])
  expect(reflected[index(39, 50)]).toBe(100)
  expect(reflected[index(35, 53)]).toBe(150)
  expect(reflected.filter(Boolean)).toHaveLength(20)
})

test('perspective places the source center on the intersection of the destination diagonals', () => {
  const box = { x: 10, y: 10, width: 100, height: 100 }
  const quad: Quad = [[300, 200], [400, 200], [450, 300], [250, 300]]
  const patch = { x: 57, y: 57, width: 6, height: 6 }
  const result = warpMask(maskOf(patch), box, quad)
  expect(result[index(350, 233)]).toBe(255)
  expect(result[index(350, 250)]).toBe(0)
  expect(result[index(360, 233)]).toBe(0)
  const all = warpMask(maskOf(box), box, quad)
  expect(all[index(280, 220)]).toBe(0)
  expect(all[index(280, 280)]).toBe(255)
})
