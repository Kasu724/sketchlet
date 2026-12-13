import { expect, test } from '@playwright/test'

test('variable pen pressure changes width while steady pressure and touch retain nominal width', async ({ page }) => {
  await page.goto('/?compact')
  await page.locator('sketchlet-canvas canvas').waitFor()
  const result = await page.evaluate(() => {
    const pad = document.querySelector('sketchlet-canvas')!
    const canvas = pad.shadowRoot!.querySelector('canvas')!
    const { x, y, width, height } = canvas.getBoundingClientRect()
    pad.penSize = 40
    function line(kind: string, row: number, pressures: number[]) {
      const fire = (type: string, fraction: number, pressure: number) => {
        canvas.dispatchEvent(new PointerEvent(type, {
          pointerType: kind, pointerId: 12, isPrimary: true, pressure, buttons: 1,
          clientX: x + width * fraction, clientY: y + height * row,
        }))
      }
      pressures.forEach((p, i) => fire(i ? 'pointermove' : 'pointerdown', 0.1 + i * 0.2, p))
      fire('pointerup', 0.9, 0)
    }
    line('pen', 0.2, [0.1, 0.1, 0.5, 0.9, 0.9])
    line('pen', 0.4, [0.9, 0.9, 0.9, 0.9, 0.9])
    line('touch', 0.6, [0.1, 0.1, 0.5, 0.9, 0.9])
    line('mouse', 0.8, [0, 0, 0, 0, 0])
    function widths(x: number) {
      const { data } = canvas.getContext('2d')!.getImageData(x * canvas.width, 0, 1, canvas.height)
      return [1, 2, 3, 4].map(row => {
        let count = 0
        for (let y = 0; y < canvas.height; y++) {
          if (Math.abs(y / canvas.height - row / 5) < 0.09 && data[4 * y + 3] > 127) count++
        }
        return count
      })
    }
    return { light: widths(0.2), firm: widths(0.8) }
  })
  expect(result.light[0]).toBeGreaterThan(0)
  expect(result.firm[0]).toBeGreaterThan(result.light[0] * 1.7)
  for (const widths of [result.light, result.firm]) {
    expect(Math.abs(widths[1] - widths[2])).toBeLessThanOrEqual(1)
    expect(Math.abs(widths[2] - widths[3])).toBeLessThanOrEqual(1)
    expect(widths[1]).toBeGreaterThan(result.light[0])
    expect(widths[1]).toBeLessThan(result.firm[0])
  }
})

test.describe('high-density touch viewport', () => {
  test.use({ deviceScaleFactor: 3, hasTouch: true, viewport: { width: 390, height: 844 } })

  test('tap and rotation keep one document and a bounded backing store', async ({ page }) => {
    await page.goto('/?compact')
    const canvas = page.locator('sketchlet-canvas canvas')
    await canvas.tap()
    const snapshot = () => page.evaluate(() => document.querySelector('sketchlet-canvas')!.getDocument())
    const documentBefore = await snapshot()
    expect(documentBefore.operations).toHaveLength(1)
    await page.setViewportSize({ width: 844, height: 390 })
    for (const width of [640, 3000, 300]) {
      await page.evaluate(w => {
        const host = document.querySelector('sketchlet-canvas')!
        host.style.width = w + 'px'
        host.style.maxWidth = 'none'
      }, width)
      await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => {
        const box = el.getBoundingClientRect()
        return el.width <= 2 * box.width && el.height <= 2 * box.height &&
          el.width * el.height <= 4000000 && el.width >= Math.min(2200, box.width * 1.98) &&
          Math.abs(box.height / box.width - 0.75) < 0.001 && getComputedStyle(el).touchAction === 'none'
      })).toBe(true)
      expect(await snapshot()).toEqual(documentBefore)
    }
  })
})
