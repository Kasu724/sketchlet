import { expect, test, type Page } from '@playwright/test'
import type { SketchletCanvas } from 'sketchlet'

const host = (page: Page) => page.locator('sketchlet-canvas')
const button = (page: Page, name: string) => host(page).getByRole('button', { name, exact: true })
const canvas = (page: Page) => host(page).locator('canvas')
const documentOf = (page: Page) => host(page).evaluate((el: SketchletCanvas) => el.getDocument())
const preview = (page: Page) => host(page).locator('.figure-preview')

async function drag(page: Page) {
  const box = (await canvas(page).boundingBox())!
  await page.mouse.move(box.x + box.width * .25, box.y + box.height * .25)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * .75, box.y + box.height * .75, { steps: 5 })
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await button(page, 'Line and shape').click()
})

test('view controls are contiguous and reset both flips and rotation after drawing', async ({ page }) => {
  const bar = host(page).locator('.bar')
  await expect(bar.locator('hr')).toHaveCount(0)
  const order = await bar.locator('button').evaluateAll(all => all.map(el => el.dataset.id))
  expect(order.slice(0, 11)).toEqual(['undo', 'redo', 'clear', 'out', 'in', 'resetZoom', 'left', 'right', 'resetRotation', 'mirror', 'vertical'])
  await button(page, 'Flip vertically').click()
  await button(page, 'Flip horizontally').click()
  await drag(page)
  await page.mouse.up()
  const doc = await documentOf(page)
  const mark = doc.operations[0]
  if (mark.type !== 'stroke') throw new Error('Expected a straight line')
  expect(mark.samples).toHaveLength(2)
  expect(mark.samples[0][0]).toBeCloseTo(.75, 2)
  expect(mark.samples[0][1]).toBeCloseTo(.75, 2)
  await button(page, 'Rotate right').click()
  await button(page, 'Zoom in').click()
  await button(page, 'Reset zoom').click()
  await expect(bar.locator('.angle')).toHaveText('15°')
  await expect(bar.locator('[data-id=percent]')).toHaveText('100%')
  await button(page, 'Zoom in').click()
  await button(page, 'Reset rotation').click()
  await expect(bar.locator('.angle')).toHaveText('0°')
  await expect(bar.locator('[data-id=percent]')).toHaveText('125%')
  await expect(button(page, 'Flip vertically')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Control+0')
  for (const name of ['Flip vertically', 'Flip horizontally']) await expect(button(page, name)).toHaveAttribute('aria-pressed', 'false')
  await expect(bar.locator('.angle')).toHaveText('0°')
  await expect(bar.locator('[data-id=percent]')).toHaveText('100%')
  expect(await documentOf(page)).toEqual(doc)
})

test('preview, cancel, release and undo a single outlined or filled shape', async ({ page }) => {
  await button(page, 'Rectangle').click()
  await drag(page)
  await expect(preview(page)).toBeVisible()
  expect((await documentOf(page)).operations).toHaveLength(0)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(preview(page)).toHaveCount(0)
  expect((await documentOf(page)).operations).toHaveLength(0)
  await drag(page)
  await page.mouse.up()
  const rectangle = await documentOf(page)
  expect(rectangle.version).toBe(2)
  expect(rectangle.operations).toHaveLength(1)
  const mark = rectangle.operations[0]
  expect(mark.type === 'stroke' && mark.samples.length).toBe(5)
  await button(page, 'Ellipse').click()
  await host(page).getByRole('checkbox', { name: 'Fill' }).check()
  await host(page).getByRole('tab', { name: 'Tool Property' }).click()
  await host(page).getByLabel('Figure opacity', { exact: true }).fill('50')
  await drag(page)
  await page.mouse.up()
  const filled = await documentOf(page)
  expect(filled.version).toBe(3)
  expect(filled.operations[1]).toMatchObject({ fill: true })
  const pixels = await host(page).evaluate(async (el: SketchletCanvas, doc) => {
    el.loadDocument(doc)
    const image = await createImageBitmap(await el.exportPng({ background: 'transparent' }))
    const sheet = document.createElement('canvas')
    sheet.width = image.width
    sheet.height = image.height
    const ctx = sheet.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    image.close()
    return [ctx.getImageData(600, 450, 1, 1).data[3], ctx.getImageData(320, 250, 1, 1).data[3]]
  }, filled)
  expect(Math.abs(pixels[0] - 128)).toBeLessThanOrEqual(1)
  expect(pixels[1]).toBe(0)
  await button(page, 'Undo').click()
  expect(await documentOf(page)).toEqual(rectangle)
})

test('joined lines, curves, polygons and lasso finish once each', async ({ page }) => {
  const box = (await canvas(page).boundingBox())!
  const click = (x: number, y: number) => page.mouse.click(box.x + x * box.width, box.y + y * box.height)
  for (const name of ['Polyline', 'Continuous curve']) {
    await button(page, name).click()
    await click(.2, .4)
    await click(.4, .8)
    await click(.7, .3)
    await page.keyboard.press('Enter')
  }
  for (const name of ['Curve', 'Bézier curve']) {
    await button(page, name).click()
    await drag(page)
    await page.mouse.up()
    await expect(preview(page)).toBeVisible()
    await click(.2, .7)
    if (name === 'Bézier curve') await click(.8, .2)
    await expect(preview(page)).toHaveCount(0)
  }
  await button(page, 'Polygon').click()
  await host(page).getByLabel('Sides').fill('6')
  await drag(page)
  await page.mouse.up()
  await button(page, 'Lasso fill').click()
  await drag(page)
  await page.mouse.move(box.x + box.width * .25, box.y + box.height * .75)
  await page.mouse.up()
  const { operations } = await documentOf(page)
  expect(operations).toHaveLength(6)
  expect(operations.slice(0, 5).map(op => op.type === 'stroke' && op.samples.length)).toEqual([3, 25, 81, 81, 7])
  expect(operations[5]).toMatchObject({ fill: true })
})

test('switching tools or locking cancels a pending shape without drawing a stray mark', async ({ page }) => {
  await button(page, 'Curve').click()
  await drag(page)
  await page.mouse.up()
  await page.keyboard.press('b')
  await expect(preview(page)).toHaveCount(0)
  await page.keyboard.press('u')
  await drag(page)
  await host(page).evaluate((el: SketchletCanvas) => el.setDisabled(true))
  await page.mouse.up()
  await expect(preview(page)).toHaveCount(0)
  expect((await documentOf(page)).operations).toHaveLength(0)
})

test('zoom follows horizontal dragging in either direction without painting', async ({ page }) => {
  await button(page, 'Zoom').click()
  const box = (await canvas(page).boundingBox())!
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  const scale = host(page).locator('[data-id=percent]')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await expect(scale).toHaveText('100%')
  await page.mouse.move(x + 160, y + 50, { steps: 5 })
  await expect(scale).toHaveText('200%')
  await page.mouse.move(x - 160, y, { steps: 5 })
  await page.mouse.up()
  await expect(scale).toHaveText('50%')
  await button(page, 'Reset zoom').click()
  await expect(scale).toHaveText('100%')
  expect((await documentOf(page)).operations).toHaveLength(0)
})
