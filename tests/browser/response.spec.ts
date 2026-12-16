import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from '@playwright/test'
import type { BrushDetail, SketchletCanvas, Stroke } from '../../src/contract.js'

const brush = {
  opacity: 100, flow: 100, hardness: 100, roundness: 100, angle: 0, spacing: 10, pressure: false, seed: 1,
}

test('pressure, tilt and speed change the intended brush output', async ({ page }) => {
  await page.goto('/')
  const result = await page.locator('sketchlet-canvas').evaluate((pad: SketchletCanvas, base) => {
    const canvas = pad.shadowRoot!.querySelector('canvas')!
    const context = canvas.getContext('2d')!
    const downward = [100, 80, 50, 20, 0]
    const upward = [20, 25, 40, 75, 80]
    const samples: Stroke['samples'] = Array.from({ length: 81 }, (_, i) => [.1 + i * .01, .5, i < 40 ? .25 : .75])
    const motion = samples.flatMap((_, i) => i < 40 ? [0, 0, 0] : [1, 1, 0])
    const measure = (detail: BrushDetail, settings: Partial<typeof base> = {}) => {
      pad.loadDocument({ version: 5, width: 1200, height: 900, operations: [
        { type: 'stroke', tool: 'pen', color: '#202532', size: 70, samples, motion, brush: { ...base, ...settings, detail } },
      ] })
      return [.3, .7].map(x => {
        const { data } = context.getImageData(x * canvas.width, 0, 1, canvas.height)
        return {
          alpha: data[4 * Math.floor(canvas.height / 2) + 3],
          width: data.filter((value, index) => index % 4 === 3 && value > 8).length,
        }
      })
    }
    const sparse = { flow: 20, spacing: 20 }
    return {
      sizePressure: measure({ pressureCurve: downward }, { pressure: true }),
      opacityPressure: measure({ opacityPressure: 100, opacityPressureCurve: downward }),
      densityPressure: measure({ densityPressure: 100, densityPressureCurve: downward }, sparse),
      sizeTilt: measure({ sizeTiltMax: 150, sizeTiltCurve: [0, 25, 50, 75, 100] }),
      opacityTilt: measure({ opacityTilt: 100, opacityTiltCurve: upward }),
      densityTilt: measure({ densityTilt: 100, densityTiltCurve: upward }, sparse),
      densitySpeed: measure({ densitySpeed: 90 }, sparse),
      thicknessPressure: measure({ thicknessPressure: 100, thicknessPressureCurve: downward }),
      noTilt: measure({ ignoreTilt: true, sizeTilt: 100, opacityTilt: 100, densityTilt: 100,
        sizeTiltCurve: [0, 0, 0, 0, 0] }),
    }
  }, brush)

  expect(result.sizePressure[0].width).toBeGreaterThan(result.sizePressure[1].width * 2.5)
  expect(result.thicknessPressure[0].width).toBeGreaterThan(result.thicknessPressure[1].width * 2.5)
  expect(result.sizeTilt[1].width).toBeGreaterThan(result.sizeTilt[0].width * 1.4)
  expect(result.opacityPressure[0].alpha).toBeCloseTo(204, -1)
  expect(result.opacityPressure[1].alpha).toBeCloseTo(51, -1)
  expect(result.opacityTilt[0].alpha).toBeCloseTo(51, -1)
  expect(result.opacityTilt[1].alpha).toBeCloseTo(204, -1)
  expect(result.densityPressure[0].alpha).toBeGreaterThan(result.densityPressure[1].alpha * 2)
  expect(result.densityTilt[1].alpha).toBeGreaterThan(result.densityTilt[0].alpha * 2)
  expect(result.densitySpeed[0].alpha).toBeGreaterThan(result.densitySpeed[1].alpha * 2)
  expect(result.noTilt[0].alpha).toBe(255)
  expect(result.noTilt[1].alpha).toBe(255)
})

test('dab spacing follows a tip that narrows with pressure, tilt or speed', async ({ page }) => {
  await page.goto('/')
  const gaps = await page.locator('sketchlet-canvas').evaluate((pad: SketchletCanvas, base) => {
    const canvas = pad.shadowRoot!.querySelector('canvas')!
    const context = canvas.getContext('2d')!
    const countGaps = (detail: BrushDetail, pressure: boolean) => {
      const samples: Stroke['samples'] = Array.from({ length: 31 }, (_, i) => [.1 + i * .025, .5, i < 10 ? 1 : .1])
      const motion = samples.flatMap((_, i) => i < 10 ? [0, 0, 0] : [1, 1, 0])
      pad.loadDocument({ version: 5, width: 1200, height: 900, operations: [
        { type: 'stroke', tool: 'pen', color: '#202532', size: 80, samples, motion,
          brush: { ...base, pressure, spacing: detail.thicknessPressure ? 10 : 25,
            roundness: detail.thicknessPressure ? 50 : 100, angle: detail.thicknessPressure ? 90 : 0, detail } },
      ] })
      const { data } = context.getImageData(canvas.width * .42, canvas.height * .5, canvas.width * .38, 1)
      return data.filter((value, index) => index % 4 === 3 && value === 0).length
    }
    return [countGaps({ pressureCurve: [0, 25, 50, 75, 100] }, true),
      countGaps({ sizeTilt: 90 }, false), countGaps({ sizeSpeed: 90 }, false),
      countGaps({ thicknessPressure: 100 }, false)]
  }, brush)
  expect(gaps).toEqual([0, 0, 0, 0])
})

test('an edited opacity spline renders during pen input and replays alongside legacy curves', async ({ page }) => {
  await page.goto('/')
  const host = page.locator('sketchlet-canvas')
  await host.getByRole('button', { name: 'Brush editor', exact: true }).click()
  const editor = host.getByRole('dialog', { name: 'Sub Tool Detail' })
  await editor.getByRole('slider', { name: 'Brush size', exact: true }).fill('80')
  await editor.locator('nav').getByRole('button', { name: 'Ink', exact: true }).click()
  await editor.getByRole('button', { name: 'Opacity Dynamics', exact: true }).click()
  const opacity = host.getByRole('dialog', { name: 'Opacity Dynamics', exact: true })
  await opacity.getByRole('checkbox', { name: 'Pen pressure', exact: true }).check()
  const graph = opacity.getByRole('group', { name: 'Opacity pressure curve', exact: true })
  await graph.getByRole('button', { name: 'Firm', exact: true }).click()
  await graph.getByRole('slider', { name: 'Output at 50% pressure', exact: true }).press('End')
  await page.keyboard.press('Escape')
  await editor.getByRole('button', { name: 'Close brush editor', exact: true }).click()

  const result = await host.evaluate((pad: SketchletCanvas) => {
    const canvas = pad.shadowRoot!.querySelector('canvas')!
    const { x, y, width, height } = canvas.getBoundingClientRect()
    const pen = (type: string, fraction: number, pressure: number) => canvas.dispatchEvent(new PointerEvent(type, {
      pointerType: 'pen', pointerId: 12, isPrimary: true, pressure, buttons: type === 'pointerup' ? 0 : 1,
      clientX: x + width * fraction, clientY: y + height * .5,
    }))
    pen('pointerdown', .1, .25)
    for (let i = 1; i <= 32; i++) pen('pointermove', .1 + i * .025, i < 8 ? .25 : .5)
    pen('pointerup', .9, 0)
    const saved = pad.getDocument()
    const context = canvas.getContext('2d')!
    const alpha = () => context.getImageData(canvas.width * .5, canvas.height * .5, 1, 1).data[3]
    const splineAlpha = alpha()
    const pixels = canvas.toDataURL()
    pad.loadDocument(JSON.parse(JSON.stringify(saved)))
    const replayed = pixels === canvas.toDataURL()

    const legacy = structuredClone(saved)
    const stroke = legacy.operations[0]
    if (stroke.type !== 'stroke' || !stroke.brush?.detail) throw Error('missing stroke detail')
    stroke.brush.detail.opacityPressureCurve = [0, 25, 50, 75, 100]
    pad.loadDocument(legacy)
    return { saved: saved.operations[0], splineAlpha, replayed, legacyAlpha: alpha(), legacy: pad.getDocument().operations[0] }
  })

  expect(result.saved).toMatchObject({ brush: { detail: { opacityPressure: 100, opacityPressureCurve: [0, 0, 50, 100, 100, 100] } } })
  expect(result.splineAlpha).toBeCloseTo(191, -1)
  expect(result.replayed).toBe(true)
  expect(result.legacyAlpha).toBeCloseTo(128, -1)
  expect(result.legacy).toMatchObject({ brush: { detail: { opacityPressureCurve: [0, 25, 50, 75, 100] } } })
})

test('an imported response affects pen input and replays from its saved stroke', async ({ page }, info) => {
  const path = info.outputPath('response.sut')
  const database = new DatabaseSync(path)
  database.exec(`CREATE TABLE Node (NodeName TEXT, NodeVariantID INTEGER);
    INSERT INTO Node VALUES ('Response pen',1);
    CREATE TABLE Variant (VariantID INTEGER PRIMARY KEY, BrushSize REAL, BrushOpacityEffector BLOB);`)
  const opacity = Buffer.alloc(88)
  const header = [44, 240, 16, 0, 0, 0, 0, 0, 44, 0, 100, 12, 2, 16]
  header.forEach((value, index) => opacity.writeUInt32BE(value, index * 4))
  opacity.writeDoubleBE(1, 64)
  opacity.writeDoubleBE(1, 72)
  database.prepare('INSERT INTO Variant VALUES (1, 80, ?)').run(opacity)
  database.close()

  await page.goto('/')
  const host = page.locator('sketchlet-canvas')
  await host.locator('.imports input').setInputFiles({ name: 'Response.sut', mimeType: 'application/octet-stream', buffer: readFileSync(path) })
  await expect(host.getByRole('button', { name: 'Response pen' })).toHaveAttribute('aria-pressed', 'true')
  const result = await host.evaluate((pad: SketchletCanvas) => {
    const canvas = pad.shadowRoot!.querySelector('canvas')!
    const { x, y, width, height } = canvas.getBoundingClientRect()
    const pen = (type: string, fraction: number, pressure: number) => canvas.dispatchEvent(new PointerEvent(type, {
      pointerType: 'pen', pointerId: 12, isPrimary: true, pressure, buttons: type === 'pointerup' ? 0 : 1,
      clientX: x + width * fraction, clientY: y + height * .5,
    }))
    pen('pointerdown', .1, .25)
    for (let i = 1; i <= 32; i++) pen('pointermove', .1 + i * .025, i < 16 ? .25 : .75)
    pen('pointerup', .9, 0)
    const saved = pad.getDocument()
    const context = canvas.getContext('2d')!
    const values = [.32, .72].map(x => context.getImageData(canvas.width * x, canvas.height * .5, 1, 1).data[3])
    const pixels = canvas.toDataURL()
    pad.loadDocument(JSON.parse(JSON.stringify(saved)))
    return { values, replayed: pixels === canvas.toDataURL(), saved }
  })
  expect(result.values[0]).toBeCloseTo(191, -1)
  expect(result.values[1]).toBeCloseTo(64, -1)
  expect(result.replayed).toBe(true)
  expect(result.saved.operations[0]).toMatchObject({
    brush: { pressure: false, detail: { opacityPressure: 100, opacityPressureCurve: [0, 100, 100, 0] } },
  })
})
