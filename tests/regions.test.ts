import { expect, test } from 'vitest'
import { region, type RegionOptions } from '../src/core/regions.js'

function scene(rows: string[]) {
  const width = rows[0].length, height = rows.length
  const data = new Uint8ClampedArray(width * height * 4)
  const lasso = new Uint8Array(width * height)
  const index = (x: number, y: number) => y * width + x
  for (const [i, c] of [...rows.join('')].entries()) {
    data[4 * i + 3] = c === '.' ? 0 : c === '+' ? 125 : 255
    if (i % width && i % width < width - 1 && i >= width && i < width * (height - 1)) lasso[i] = 1
  }
  const fill = (seed: number | Uint8Array, options: Partial<RegionOptions> = {}) => region(data, width, height, seed, {
    tolerance: 0, gap: 0, expand: 0, antialias: false, connected: true, target: 'transparent', ...options,
  })
  return { fill, index, lasso }
}

test('bucket matches alpha, respects connected regions and closes a small break', () => {
  const { fill, index } = scene(['.......', '.##.##.', '.#...#.', '.#...#.', '.#####.', '.......'])
  const seed = index(3, 2)
  expect(fill(seed)[0]).toBe(255)
  expect(fill(seed, { gap: 1 })[0]).toBe(0)
  expect(fill(seed, { gap: 1, connected: false })[0]).toBe(255)
  const { fill: match } = scene(['.+#'])
  expect([...match(0)]).toEqual([255, 0, 0])
  expect([...match(0, { tolerance: 50 })]).toEqual([255, 255, 0])
})

test('enclosure leaves the exterior and the surrounding ink untouched', () => {
  const { fill, index, lasso } = scene(['.........', '.........', '..#####..', '..#.+.#..', '..#####..', '.........', '.........'])
  const mask = fill(lasso)
  expect(mask[index(3, 3)]).toBe(255)
  expect(mask[index(4, 3)]).toBe(0)
  expect(mask[index(1, 1)]).toBe(0)
  for (const target of ['translucent', 'all'] as const) {
    const result = fill(lasso, { target })
    expect(result[index(4, 3)]).toBe(255)
    expect(result[index(2, 3)]).toBe(0)
  }
  lasso[index(3, 3)] = 0
  expect(fill(lasso, { target: 'translucent' }).some(Boolean)).toBe(false)
})

test('area scaling grows or contracts the selected area and smoothing softens corners', () => {
  const { fill, index } = scene(['.....', '.###.', '.###.', '.###.', '.....'])
  const seed = index(2, 2)
  expect(fill(seed, { expand: 1 })[index(0, 2)]).toBe(255)
  expect(fill(seed, { expand: -1 }).filter(Boolean)).toHaveLength(1)
  const mask = fill(seed, { antialias: true })
  expect(mask[seed]).toBe(255)
  expect(mask[index(1, 1)]).toBeGreaterThan(0)
  expect(mask[index(1, 1)]).toBeLessThan(255)
})
