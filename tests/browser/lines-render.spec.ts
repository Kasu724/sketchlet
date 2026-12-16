import { expect, test } from '@playwright/test'
import type { BrushDetail, SketchletCanvas, Stroke } from '../../src/contract.js'

const base = {
  opacity: 100, flow: 100, hardness: 100, spacing: 5, roundness: 100, angle: 0, pressure: false, seed: 7,
}

test('the first impression follows the first moving segment and a tap still paints', async ({ page }) => {
  await page.goto('/')
  const result = await page.locator('sketchlet-canvas').evaluate((pad: SketchletCanvas, brush) => {
    const canvas = pad.shadowRoot!.querySelector('canvas')!
    const context = canvas.getContext('2d')!
    const alpha = (x: number, y: number) =>
      context.getImageData(x * canvas.width / 1200, y * canvas.height / 900, 1, 1).data[3]
    const render = (samples: Stroke['samples']) => {
      pad.loadDocument({ version: 5, width: 1200, height: 900, operations: [{
        type: 'stroke', tool: 'pen', color: '#334455', size: 200, samples,
        brush: { ...brush, roundness: 35, angle: -90, spacing: 150,
          detail: { shape: 'square', angleMode: 'direction' } },
      }] })
      return [alpha(680, 450), alpha(600, 370), alpha(600, 450)]
    }
    return [
      render([[.5,.5,.5], [.5,.5,.5], [.5,.7,.5]]),
      render([[.5,.5,.5], [.7,.5,.5]]),
      render([[.5,.5,.5]]),
    ]
  }, base)
  expect(result).toEqual([[255, 0, 255], [0, 255, 255], [0, 255, 255]])
})

test('Darken preserves the strongest dab and Compare density respects the previous layer pixels', async ({ page }) => {
  await page.goto('/')
  const result = await page.locator('sketchlet-canvas').evaluate((pad: SketchletCanvas, brush) => {
    const canvas = pad.shadowRoot!.querySelector('canvas')!
    const context = canvas.getContext('2d')!
    const previous: Stroke = {
      type: 'stroke', tool: 'pen', color: '#ff0000', size: 100, samples: [[.5,.5,.5]],
      brush: { ...brush, opacity: 60 },
    }
    return [40, 60, 80].map(flow => {
      const detail: BrushDetail = { darkenTips: true, blend: 'compare-density', shape: 'square', densityGap: true }
      pad.loadDocument({ version: 5, width: 1200, height: 900, operations: [previous, {
        ...previous, color: '#0000ff', samples: [[.25,.5,.5], [.75,.5,.5]], brush: { ...brush, flow, detail },
      }] })
      return [.35, .5].map(x => Array.from(context.getImageData(x * canvas.width, .5 * canvas.height, 1, 1).data))
    })
  }, base)
  for (const [index, [clear, covered]] of result.entries()) {
    expect(clear.slice(0, 3)).toEqual([0, 0, 255])
    expect(clear[3]).toBeCloseTo((index + 2) * 51, -1)
    expect(covered.slice(0, 3)).toEqual(index < 2 ? [255, 0, 0] : [0, 0, 255])
    expect(covered[3]).toBeCloseTo(index < 2 ? 153 : 204, -1)
  }
})

test('texture pressure can fade grain independently of size and density pressure', async ({ page }) => {
  await page.goto('/')
  const values = await page.locator('sketchlet-canvas').evaluate((pad: SketchletCanvas, brush) => {
    const canvas = pad.shadowRoot!.querySelector('canvas')!
    const context = canvas.getContext('2d')!
    const samples: Stroke['samples'] = Array.from({ length: 41 }, (_, i) => [.1 + i * .02, .5, i < 20 ? 0 : 1])
    return [false, true].map(darkenTips => {
      const detail: BrushDetail = {
        shape: 'square', texture: 'noise', textureDensity: 100, textureMode: 'subtract', darkenTips,
        textureEach: true, texturePressure: 100, texturePressureCurve: [0, 100, 100, 0],
      }
      pad.loadDocument({ version: 5, width: 1200, height: 900, operations: [{
        type: 'stroke', tool: 'pen', color: '#334455', size: 120, samples, brush: { ...brush, spacing: 100, detail },
      }] })
      return [.3, .7].map(x => {
        const { data } = context.getImageData(x * canvas.width - 10, .5 * canvas.height - 10, 20, 20)
        return data.filter((_, i) => i % 4 === 3).reduce((sum, value) => sum + value, 0) / 400
      })
    })
  }, base)
  for (const [light, firm] of values) {
    expect(light).toBeLessThan(160)
    expect(firm).toBeGreaterThan(250)
  }
})
