import { describe, expect, it } from 'vitest'
import { surface } from '../src/contract.js'
import { outlinePath } from '../src/element/selection-tool.js'

const { width, height } = surface

describe('selection outlines', () => {
  it('compresses a solid selection and preserves a hole', () => {
    const mask = new Uint8Array(width * height)
    for (let y = 0; y < 4; y++) mask.fill(255, y * width, y * width + 4)
    mask[width + 1] = 0
    expect(outlinePath(mask)).toBe('M0 0H4V4H0ZM2 1H1V2H2Z')
  })

  it('traces separate contours for pixels that meet diagonally', () => {
    const mask = new Uint8Array(width * height)
    mask[3 * width + 2] = mask[4 * width + 3] = 255
    expect(outlinePath(mask)).toBe('M2 3H3V4H2ZM3 4H4V5H3Z')
  })

  it('keeps a visible outline when every covered pixel has low coverage', () => {
    const mask = new Uint8Array(width * height)
    expect(outlinePath(mask)).toBe('')
    mask[mask.length - 1] = 64
    expect(outlinePath(mask)).toBe(`M${width - 1} ${height - 1}H${width}V${height}H${width - 1}Z`)
  })
})
