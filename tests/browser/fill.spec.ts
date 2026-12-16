import { expect, test, type Page } from '@playwright/test'
import type { SketchletCanvas } from 'sketchlet'

const host = (page: Page) => page.locator('sketchlet-canvas')
const canvas = (page: Page) => host(page).locator('canvas')
const button = (page: Page, name: string) => host(page).getByRole('button', { name, exact: true })
const doc = (page: Page) => host(page).evaluate((el: SketchletCanvas) => el.getDocument())

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await button(page, 'Line and shape').click()
  await button(page, 'Rectangle').click()
  const box = (await canvas(page).boundingBox())!
  await page.mouse.move(box.x + box.width * .3, box.y + box.height * .3)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * .7, box.y + box.height * .7)
  await page.mouse.up()
  await host(page).evaluate((el: SketchletCanvas) => { el.color = '#2855d9' })
  await host(page).locator('.rail [data-id=fill]').click()
})

async function pixels(page: Page) {
  return host(page).evaluate(async (el: SketchletCanvas) => {
    el.loadDocument(JSON.parse(JSON.stringify(el.getDocument())))
    const image = await createImageBitmap(await el.exportPng({ background: 'transparent' }))
    const sheet = document.createElement('canvas')
    sheet.width = 1200
    sheet.height = 900
    const context = sheet.getContext('2d')!
    context.drawImage(image, 0, 0)
    image.close()
    return [100, 360, 600].map(x => [...context.getImageData(x, 450, 1, 1).data])
  })
}

test('bucket respects line art and opacity after zoom, flip, save and undo', async ({ page }) => {
  const before = await doc(page)
  await host(page).getByRole('tab', { name: 'Tool Property' }).click()
  await host(page).getByRole('slider', { name: 'Opacity', exact: true }).fill('50')
  await button(page, 'Close gaps of 4 px').click()
  await button(page, 'Zoom in').click()
  await button(page, 'Flip horizontally').click()
  await canvas(page).click()
  const result = await doc(page)
  expect(result.version).toBe(4)
  expect(result.operations).toHaveLength(2)
  expect(result.operations[1]).toMatchObject({ type: 'fill', opacity: 50 })
  const [outside, ink, inside] = await pixels(page)
  expect(outside[3]).toBe(0)
  expect(ink).toEqual([32, 37, 50, 255])
  expect(inside[2]).toBeGreaterThan(200)
  expect(Math.abs(inside[3] - 128)).toBeLessThanOrEqual(1)
  await button(page, 'Undo').click()
  expect(await doc(page)).toEqual(before)
  await host(page).getByRole('checkbox', { name: 'Apply to connected pixels only' }).uncheck()
  await canvas(page).click()
  expect((await pixels(page))[0][3]).toBeGreaterThan(120)
})

test('enclosure cancels safely and fills whole enclosed regions while preserving linework', async ({ page }) => {
  await button(page, 'Enclose and fill').click()
  const box = (await canvas(page).boundingBox())!
  const move = (x: number, y: number) => page.mouse.move(box.x + box.width * x, box.y + box.height * y)
  const loop = async (right: number) => {
    await move(.1, .1)
    await page.mouse.down()
    await move(right, .1)
    await move(right, .9)
    await move(.1, .9)
    await expect(host(page).locator('.fill-preview')).toBeVisible()
  }
  await loop(.9)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await loop(.5)
  await page.mouse.up()
  expect((await doc(page)).operations).toHaveLength(1)
  await loop(.9)
  await page.mouse.up()
  expect((await doc(page)).operations).toHaveLength(2)
  expect(await pixels(page)).toEqual([[0,0,0,0], [32,37,50,255], [40,85,217,255]])
  await loop(.9)
  await host(page).evaluate((el: SketchletCanvas) => el.setDisabled(true))
  await page.mouse.up()
  await expect(host(page).locator('.fill-preview')).toHaveCount(0)
  expect((await doc(page)).operations).toHaveLength(2)
})
