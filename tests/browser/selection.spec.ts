import { expect, test, type Page } from '@playwright/test'
import type { SketchletCanvas } from 'sketchlet'

const host = (page: Page) => page.locator('sketchlet-canvas')
const sheet = (page: Page) => host(page).locator('canvas')
const button = (page: Page, name: string) => host(page).getByRole('button', { name, exact: true })
const launcher = (page: Page) => host(page).locator('.selection-launcher')
const doc = (page: Page) => host(page).evaluate((el: SketchletCanvas) => el.getDocument())

async function point(page: Page, x: number, y: number): Promise<[number, number]> {
  const box = (await sheet(page).boundingBox())!
  return [box.x + x * box.width, box.y + y * box.height]
}

async function drag(page: Page, x: number, y: number, u: number, v: number) {
  await page.mouse.move(...await point(page, x, y))
  await page.mouse.down()
  await page.mouse.move(...await point(page, u, v), { steps: 5 })
  await page.mouse.up()
}

const alpha = (page: Page, ...xs: number[]) => sheet(page).evaluate((el: HTMLCanvasElement, positions) =>
  positions.map(x => el.getContext('2d')!.getImageData(x * el.width, .4 * el.height, 1, 1).data[3]), xs)

async function rectangle(page: Page) {
  await button(page, 'Rectangle selection').click()
  await drag(page, .2, .3, .4, .5)
  await expect(launcher(page).locator('button')).toHaveCount(8)
  await button(page, 'Fill selection').click()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await button(page, 'Selection area').click()
})

test('rectangle, ellipse, lasso and polyline create masks without painting', async ({ page }) => {
  await page.mouse.move(...await point(page, .2, .3))
  await page.mouse.down()
  for (const [x, y] of [[.4,.32],[.45,.43],[.28,.52]]) await page.mouse.move(...await point(page,x,y), { steps: 5 })
  await page.mouse.up()
  await expect(launcher(page)).toBeVisible()
  await page.mouse.click(...await point(page, .72, .6))
  await expect(launcher(page)).toBeHidden()
  await button(page, 'Polyline selection').click()
  for (const [x, y] of [[.2,.2],[.48,.37],[.2,.54],[.2,.2]]) await page.mouse.click(...await point(page,x,y))
  await expect(launcher(page)).toBeVisible()
  await button(page, 'Deselect').click()
  await button(page, 'Ellipse selection').click()
  await drag(page, .2, .25, .4, .55)
  expect((await doc(page)).operations).toHaveLength(0)
  await button(page, 'Fill selection').click()
  expect(await alpha(page,.3,.6)).toEqual([255,0])
  await button(page, 'Invert selected area').click()
  await button(page, 'Delete outside selection').click()
  expect(await alpha(page,.3,.6)).toEqual([0,0])
  await page.keyboard.press('Control+d')
  await expect(launcher(page)).toBeHidden()
})

test('pastes are isolated single-step edits that round-trip with clipped painting', async ({ page }) => {
  await rectangle(page)
  await button(page, 'Copy and paste').click()
  expect(await doc(page)).toMatchObject({ version: 7, activeLayer: 2 })
  await button(page, 'Delete').click()
  expect(await alpha(page,.3)).toEqual([255])
  await button(page, 'Undo').click()
  await button(page, 'Undo').click()
  expect((await doc(page)).operations).toHaveLength(1)
  await button(page, 'Cut and paste').click()
  await button(page, 'Delete').click()
  expect(await alpha(page,.3)).toEqual([0])
  await button(page, 'Pen').click()
  await drag(page,.1,.4,.55,.4)
  expect((await doc(page)).operations.at(-1)).toMatchObject({ type: 'stroke', clip: expect.any(Array) })
  const before = await alpha(page,.15,.3,.5)
  expect(before[0]).toBe(0)
  expect(before[1]).toBeGreaterThan(0)
  expect(before[2]).toBe(0)
  await host(page).evaluate((el: SketchletCanvas) => el.loadDocument(el.getDocument()))
  expect(await alpha(page,.15,.3,.5)).toEqual(before)
  await expect(launcher(page)).toBeHidden()
})

test('Move carries selected pixels, then the entire layer, through undo, redo and PNG export', async ({ page }) => {
  await rectangle(page)
  await button(page, 'Invert selected area').click()
  await button(page, 'Fill selection').click()
  await button(page, 'Invert selected area').click()
  await button(page, 'Move layer').click()
  await drag(page,.3,.4,.6,.4)
  expect(await alpha(page,.1,.3,.6)).toEqual([255,0,255])
  await page.keyboard.press('Control+d')
  await drag(page,.3,.4,.5,.4)
  expect(await alpha(page,.1,.3,.5,.8)).toEqual([0,255,0,255])
  await button(page, 'Undo').click()
  expect(await alpha(page,.1,.3,.6)).toEqual([255,0,255])
  await button(page, 'Redo').click()
  const exported = await host(page).evaluate(async (el: SketchletCanvas) => {
    el.loadDocument(JSON.parse(JSON.stringify(el.getDocument())))
    const bitmap = await createImageBitmap(await el.exportPng({ width: 600, height: 450, background: 'transparent' }))
    const out = document.createElement('canvas')
    out.width = 600
    out.height = 450
    const ctx = out.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return [.1,.3,.5,.8].map(x => ctx.getImageData(x * 600, 180, 1, 1).data[3])
  })
  expect(exported).toEqual([0,255,0,255])
})

test('transform preview, all switch answers, rotation, scaling and Ctrl corner warp', async ({ page }) => {
  await rectangle(page)
  const original = await doc(page)
  const handles = host(page).locator('.transform-overlay rect')
  const prompt = host(page).getByRole('dialog', { name: 'Apply transformation?' })
  await button(page, 'Scale and rotate').click()
  await expect(handles).toHaveCount(8)
  await drag(page,.3,.4,.6,.4)
  await expect.poll(() => alpha(page,.3,.6)).toEqual([0,255])
  const ants = host(page).locator('.selection-ants')
  await expect(ants).toBeVisible()
  expect((await ants.boundingBox())!.x).toBeCloseTo((await point(page,.5,.3))[0], -1)
  expect(await doc(page)).toEqual(original)
  await button(page, 'Move layer').click()
  await prompt.getByRole('button', { name: 'Cancel' }).click()
  await expect(handles).toHaveCount(8)
  await page.keyboard.press('b')
  await prompt.getByRole('button', { name: 'No' }).click()
  expect(await alpha(page,.3,.6)).toEqual([255,0])
  await expect(button(page, 'Pen')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Scale and rotate').click()
  await drag(page,.52,.4,.45,.6)
  const handle = async (i: number) => (await handles.nth(i).boundingBox())!
  expect(Math.abs((await handle(0)).y - (await handle(2)).y)).toBeGreaterThan(15)
  await host(page).locator('.transform-controls').getByText('Cancel').click()
  await button(page, 'Scale and rotate').click()
  await drag(page,.4,.5,.5,.6)
  const top = await handle(0), right = await handle(2)
  expect(right.x - top.x).toBeGreaterThan((await sheet(page).boundingBox())!.width * .25)
  await page.keyboard.down('Control')
  await drag(page,.2,.3,.26,.24)
  await page.keyboard.up('Control')
  expect((await handle(0)).y).toBeLessThan(top.y - 10)
  expect((await handle(2)).x).toBeCloseTo(right.x, 0)
  await expect.poll(async () => (await ants.boundingBox())!.y).toBeCloseTo((await handle(0)).y + 4, -1)
  await button(page, 'Move layer').click()
  await prompt.getByRole('button', { name: 'Yes' }).click()
  await expect(button(page, 'Move layer')).toHaveAttribute('aria-pressed', 'true')
  expect((await doc(page)).operations.at(-1)).toMatchObject({ type: 'region', action: 'transform' })
  await button(page, 'Undo').click()
  expect(await doc(page)).toEqual(original)
})
