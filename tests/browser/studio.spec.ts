import { expect, test, type Page } from '@playwright/test'
import type { SketchletCanvas } from 'sketchlet'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

const host = (page: Page) => page.locator('sketchlet-canvas')
const sheet = (page: Page) => host(page).locator('canvas')
const button = (page: Page, name: string) => host(page).getByRole('button', { name, exact: true })
const tab = (page: Page, name: string) => host(page).getByRole('tab', { name, exact: true })
const snapshot = (page: Page) => host(page).evaluate((el: SketchletCanvas) => el.getDocument())

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(sheet(page)).toBeVisible()
})

test('drag tabs between groups, float and snap to both edges without losing a drawing', async ({ page }) => {
  await sheet(page).click()
  const original = await snapshot(page)
  const color = tab(page, 'Color')
  const drag = async (x: number, y: number) => {
    const box = (await color.boundingBox())!
    await page.mouse.move(box.x + 12, box.y + 12)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 8 })
    await expect(page.locator('.drop')).toBeVisible()
    await page.mouse.up()
  }
  await drag(640, 180)
  await expect(host(page).locator('.floating')).toHaveCount(1)
  await drag(1270, 200)
  await expect(host(page).locator('.right')).toContainText('Color')
  const destination = (await host(page).locator('.size-grid').boundingBox())!
  await drag(destination.x + 60, destination.y + 36)
  await expect(host(page).locator('.left .panel')).toHaveCount(2)
  await expect(host(page).locator('.size-grid')).toBeHidden()
  await tab(page, 'Brush Size').click()
  await expect(host(page).locator('.size-grid')).toBeVisible()
  await drag(4, 500)
  await expect(host(page).locator('.left .panel')).toHaveCount(3)
  await button(page, 'Reset panels').click()
  await expect(host(page).locator('.left .panel').first()).toContainText('Color')
  expect(await snapshot(page)).toEqual(original)
})

test('focused shortcuts, pan and inverse drawing coordinates preserve canonical pixels', async ({ page }) => {
  const canvas = sheet(page)
  await canvas.focus()
  await page.keyboard.press('Control+=')
  await expect(host(page).locator('[data-id=percent]')).toHaveText('125%')
  await page.keyboard.press('Control+-')
  await expect(host(page).locator('[data-id=percent]')).toHaveText('100%')
  await page.keyboard.press('Control+Shift++')
  await page.keyboard.press('m')
  await page.keyboard.press('.')
  await page.keyboard.press('h')
  const before = (await canvas.boundingBox())!
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.mouse.down()
  await page.mouse.move(before.x + before.width / 2 + 50, before.y + before.height / 2 + 30)
  await page.mouse.up()
  const box = (await canvas.boundingBox())!
  expect(box.x - before.x).toBeCloseTo(50, -1)
  expect((await snapshot(page)).operations).toHaveLength(0)
  await page.keyboard.press('b')
  const dx = await canvas.evaluate(el => el.clientWidth * 1.25 / 5)
  await page.mouse.click(box.x + box.width / 2 + dx * Math.cos(Math.PI / 12), box.y + box.height / 2 + dx * Math.sin(Math.PI / 12))
  const doc = await snapshot(page)
  expect(doc.version).toBe(2)
  const mark = doc.operations[0]
  if (mark.type !== 'stroke') throw new Error('Expected a mark')
  expect(mark.samples[0][0]).toBeCloseTo(.3, 2)
  expect(mark.samples[0][1]).toBeCloseTo(.5, 2)
  await page.keyboard.press('Control+0')
  await expect(host(page).locator('.angle')).toHaveText('0°')
  expect(await snapshot(page)).toEqual(doc)
  await page.locator('#download').focus()
  await page.keyboard.press('e')
  await expect(button(page, 'Pen')).toHaveAttribute('aria-pressed', 'true')
  await canvas.focus()
  await page.keyboard.press('Control+z')
  expect((await snapshot(page)).operations).toHaveLength(0)
})

test('size grid, eyedropper, color ring and brush dynamics affect only new strokes', async ({ page }) => {
  const canvas = sheet(page)
  await expect(host(page).locator('.size-grid button')).toHaveCount(40)
  await button(page, 'Calligraphy').click()
  await button(page, '50 px').click()
  const hex = host(page).getByLabel('Hex color')
  await hex.fill('#ce3649')
  await hex.press('Enter')
  await canvas.click()
  await button(page, 'Eraser').click()
  await button(page, '2000 px').click()
  await button(page, 'Pen').click()
  await expect(button(page, '50 px')).toHaveAttribute('aria-pressed', 'true')
  await hex.fill('#2855d9')
  await hex.press('Enter')
  await button(page, 'Eyedropper').click()
  await canvas.click()
  await expect(host(page).getByLabel('Hex color')).toHaveValue('#ce3649')
  const wheel = (await host(page).locator('.wheel').boundingBox())!
  await page.mouse.click(wheel.x + wheel.width / 2, wheel.y + 5)
  await host(page).locator('.sv').click()
  await expect(host(page).getByLabel('Hex color')).not.toHaveValue('#ce3649')
  await tab(page, 'Tool Property').click()
  await host(page).locator('[data-key=opacity]').fill('42')
  const dynamics = host(page).getByRole('dialog', { name: 'Brush Size Dynamics', exact: true })
  await host(page).locator('.brush-quick').getByRole('button', { name: 'Brush Size Dynamics', exact: true }).click()
  await dynamics.getByRole('checkbox', { name: 'Random', exact: true }).check()
  await dynamics.getByRole('slider', { name: 'Random minimum' }).fill('64')
  await button(page, '0.7 px').click()
  await expect(dynamics).toBeHidden()
  await canvas.click()
  const doc = await snapshot(page)
  expect(doc.operations).toMatchObject([
    { color: '#ce3649', size: 50, brush: { roundness: 18, angle: -30, opacity: 100, pressure: false } },
    { size: .7, brush: { opacity: 42, pressure: false, detail: { sizeRandom: 36 } } },
  ])
  expect(doc.operations[0]).not.toHaveProperty('brush.detail.sizeRandom')
  await host(page).evaluate((el: SketchletCanvas, doc) => {
    el.setDisabled(true)
    el.loadDocument(doc)
  }, doc)
  await expect(button(page, 'Pen')).toBeDisabled()
  expect(await snapshot(page)).toEqual(doc)
})

test('import ABR and SUT through the file input and replay both in PNG output', async ({ page }, info) => {
  const file = host(page).locator('input[type=file]')
  // A two-pixel sampled ABR tip with an opaque left half.
  const data = Buffer.alloc(46)
  data.writeUInt16BE(1, 0)
  data.writeUInt16BE(1, 2)
  data.writeUInt16BE(2, 4)
  data.writeUInt32BE(36, 6)
  data.writeUInt16BE(25, 14)
  data.writeUInt32BE(1, 33)
  data.writeUInt32BE(2, 37)
  data.writeUInt16BE(8, 41)
  data[44] = 255
  await file.setInputFiles({ name: 'Tile.abr', mimeType: 'application/octet-stream', buffer: data })
  await expect(button(page, 'Tile 1')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '100 px').click()
  await sheet(page).hover()
  const outline = host(page).locator('.brush-cursor')
  await expect(outline).toHaveAttribute('data-shape', 'material')
  await expect(outline.locator('path').first()).toHaveAttribute('d', /^M.*L/)
  await sheet(page).click()

  const path = info.outputPath('stamp.sut')
  const db = new DatabaseSync(path)
  db.exec(`CREATE TABLE Node (NodeName TEXT, NodeVariantID INTEGER);
    INSERT INTO Node VALUES ('Cloud', 1);
    CREATE TABLE Variant (VariantID INTEGER PRIMARY KEY, BrushSize REAL, Opacity REAL, BrushHardness REAL);
    INSERT INTO Variant VALUES (1, 90, 50, 90);`)
  db.close()
  await file.setInputFiles({ name: 'Cloud.sut', mimeType: 'application/octet-stream', buffer: readFileSync(path) })
  await expect(button(page, 'Cloud')).toHaveAttribute('aria-pressed', 'true')
  await sheet(page).click({ position: { x: 80, y: 80 } })
  const document = await snapshot(page)
  expect(document.tips).toEqual([{ width: 2, height: 1, alpha: '/wA=' }])
  expect(document.operations).toMatchObject([
    { size: 100, brush: { tip: 0 } },
    { size: 90, brush: { opacity: 50, hardness: 90 } },
  ])
  const pixels = await host(page).evaluate(async (el: SketchletCanvas, doc) => {
    el.clear()
    el.loadDocument(doc)
    const image = await createImageBitmap(await el.exportPng({ background: 'transparent' }))
    const canvas = window.document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 900
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    image.close()
    const at = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3]
    const mark = doc.operations[1]
    if (mark.type !== 'stroke') return []
    return [at(565, 450), at(635, 450), at(mark.samples[0][0] * 1200, mark.samples[0][1] * 900)]
  }, document)
  expect(pixels[0]).toBeGreaterThan(245)
  expect(pixels[1]).toBeLessThan(10)
  expect(Math.abs(pixels[2] - 128)).toBeLessThanOrEqual(1)
  await file.setInputFiles({ name: 'bad.abr', mimeType: 'application/octet-stream', buffer: Buffer.alloc(2) })
  await expect(host(page).locator('.presets [role=status]')).toContainText('Unsupported')
  expect(await snapshot(page)).toEqual(document)
})

test('temporary pan survives repeated drags and releases back to drawing', async ({ page }) => {
  const canvas = sheet(page)
  await canvas.focus()
  await page.keyboard.down('Space')
  for (let i = 0; i < 2; i++) {
    await page.mouse.move(700, 300)
    await page.mouse.down()
    await page.mouse.move(730, 325)
    await page.mouse.up()
  }
  await page.keyboard.up('Space')
  expect((await snapshot(page)).operations).toEqual([])
  await canvas.click()
  const before = await snapshot(page)
  expect(before.operations).toHaveLength(1)
  await canvas.click()
  expect((await snapshot(page)).operations).toHaveLength(2)
  await button(page, 'Undo').click()
  expect(await snapshot(page)).toEqual(before)
})

test('a phone can open brush properties, return to drawing and access the toolbar', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await tab(page, 'Tool Property').click()
  await button(page, 'Pen').click()
  await expect(host(page).locator('[data-key=flow]')).toBeVisible()
  await button(page, 'Collapse left pane').click()
  await expect(host(page).locator('[data-key=flow]')).toBeHidden()
  await expect(sheet(page)).toBeInViewport({ ratio: 1 })
  await expect(button(page, 'Shortcuts')).toBeInViewport({ ratio: 1 })
  await sheet(page).click()
  expect((await snapshot(page)).operations).toHaveLength(1)
})
