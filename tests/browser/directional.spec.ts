import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from '@playwright/test'
import type { SketchletCanvas } from '../../src/contract.js'

test('an imported directional nib turns the live cursor and replays taps and strokes', async ({ page }, info) => {
  const path = info.outputPath('direction.sut')
  const db = new DatabaseSync(path)
  db.exec(`CREATE TABLE Node (NodeName TEXT, NodeVariantID INTEGER);
    INSERT INTO Node VALUES ('Directional nib', 1);
    CREATE TABLE Variant (VariantID INTEGER PRIMARY KEY, BrushSize REAL, BrushThickness INTEGER,
      BrushVerticalThicknes INTEGER, BrushRotationEffector INTEGER, BrushRotationRandomScale INTEGER,
      BrushAutoIntervalType INTEGER, CompositeMode INTEGER, BrushBlendPatternByDarken INTEGER);
    INSERT INTO Variant VALUES (1, 90, 60, 0, 195, 23, 3, 34, 1);`)
  db.close()
  await page.goto('/')
  const pad = page.locator('sketchlet-canvas')
  await pad.locator('.imports input').setInputFiles({
    name: 'direction.sut', mimeType: 'application/octet-stream', buffer: readFileSync(path),
  })
  await expect(pad.getByRole('button', { name: 'Directional nib', exact: true })).toHaveAttribute('aria-pressed', 'true')
  const canvas = pad.locator('canvas')
  const { x, y, width, height } = (await canvas.boundingBox())!
  const cx = x + width * .5
  const cy = y + height * .5
  const cursor = pad.locator('.brush-cursor')
  const ratio = () => cursor.evaluate((svg: SVGSVGElement) => {
    const box = svg.getBBox()
    return box.width / box.height
  })
  await page.mouse.move(cx - 50, cy)
  await page.mouse.move(cx, cy)
  expect(await ratio()).toBeCloseTo(.6, 1)
  await page.mouse.move(cx, cy + 50)
  expect(await ratio()).toBeCloseTo(1 / .6, 1)
  // Seed 9 exposes edge differences when Chromium rasterizes the rotated tips
  // incrementally during drawing and in a single batch on document load.
  await page.evaluate(() => { Math.random = () => 9 / 2 ** 32 })
  await page.mouse.click(cx, cy)
  await page.mouse.move(x + width * .25, y + height * .25)
  await page.mouse.down()
  await page.mouse.move(x + width * .25, y + height * .75, { steps: 8 })
  await page.mouse.up()
  const result = await pad.evaluate((el: SketchletCanvas) => {
    const canvas = el.shadowRoot!.querySelector('canvas')!
    const ctx = canvas.getContext('2d')!
    const alpha = [.25, .5].map(x => ctx.getImageData(canvas.width * x, canvas.height / 2, 1, 1).data[3])
    const pixels = () => ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const live = pixels()
    const snapshot = el.getDocument()
    el.loadDocument(snapshot)
    const replay = pixels()
    return { alpha, same: live.every((value, i) => value === replay[i]) }
  })
  expect(result).toEqual({ alpha: [255, 255], same: true })
})
