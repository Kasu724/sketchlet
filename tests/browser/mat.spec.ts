import { expect, test, type Page } from '@playwright/test'
import type { SketchletCanvas } from 'sketchlet'

type Point = { x: number; y: number }

const host = (page: Page) => page.locator('sketchlet-canvas')
const viewport = (page: Page) => host(page).locator('.viewport')
const sheet = (page: Page) => viewport(page).locator('canvas')
const button = (page: Page, name: string) => host(page).getByRole('button', { name, exact: true })
const tool = (page: Page, name: string) => host(page).getByRole('group', { name: 'Tools', exact: true })
  .getByRole('button', { name, exact: true })
const snapshot = (page: Page) => host(page).evaluate((el: SketchletCanvas) => el.getDocument())

async function zoomOut(page: Page) {
  await button(page, 'Zoom out').click()
  await button(page, 'Zoom out').click()
}

async function matPoint(page: Page): Promise<Point> {
  const view = (await viewport(page).boundingBox())!
  const box = (await sheet(page).boundingBox())!
  const point = { x: view.x + 12, y: view.y + view.height / 2 }
  expect(point.x).toBeLessThan(box.x)
  return point
}

async function drag(page: Page, from: Point, to: Point, mouseButton: 'left' | 'middle' = 'left') {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down({ button: mouseButton })
  await page.mouse.move(to.x, to.y, { steps: 6 })
  await page.mouse.up({ button: mouseButton })
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(sheet(page)).toBeVisible()
  await zoomOut(page)
})

test('the mat focuses the sheet without starting drawing, erasing, filling or figures', async ({ page }) => {
  await sheet(page).click()
  const before = await snapshot(page)
  expect(before.operations).toHaveLength(1)
  await button(page, 'Rotate right').click()
  await button(page, 'Rotate right').click()
  const box = (await sheet(page).boundingBox())!
  // The corner of the rotated bounding box is inside the viewport and outside the sheet.
  const mat = { x: box.x + 8, y: box.y + 8 }
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const download = page.getByRole('button', { name: 'Download PNG' })

  const modes = [['Pen'], ['Eraser'], ['Fill'], ['Fill', 'Enclose and fill'], ['Line and shape', 'Rectangle']] as const
  for (const [name, subtool] of modes) {
    await test.step(subtool ?? name, async () => {
      await tool(page, name).click()
      if (subtool) await button(page, subtool).click()
      await download.focus()
      await expect(download).toBeFocused()
      await page.mouse.click(mat.x, mat.y)
      await expect(sheet(page)).toBeFocused()
      await page.mouse.down()
      await page.mouse.move(center.x - 35, center.y + 45, { steps: 4 })
      await page.mouse.move(center.x, center.y, { steps: 4 })
      await expect(viewport(page).locator('.figure-preview')).toHaveCount(0)
      await page.mouse.up()
      expect(await snapshot(page)).toEqual(before)
    })
  }
})

test('the pan, rotation and zoom tools can drag from the mat', async ({ page }) => {
  const initial = await snapshot(page)
  const percent = host(page).locator('[data-id=percent]')
  const angle = host(page).locator('.angle')

  for (const name of ['Pan', 'Rotate', 'Zoom']) {
    await test.step(name, async () => {
      await tool(page, name).click()
      const before = (await sheet(page).boundingBox())!
      const mat = await matPoint(page)
      await drag(page, mat, { x: mat.x + 80, y: mat.y + 25 })
      if (name === 'Pan') {
        const after = (await sheet(page).boundingBox())!
        expect(after.x - before.x).toBeCloseTo(80, 0)
        expect(after.y - before.y).toBeCloseTo(25, 0)
      } else if (name === 'Rotate') await expect(angle).toHaveText('40°')
      else await expect(percent).toHaveText('91%')
      expect(await snapshot(page)).toEqual(initial)
      await page.keyboard.press('Control+0')
      await zoomOut(page)
    })
  }
})

test('space and middle-button pan can start on the mat with the pen selected', async ({ page }) => {
  await tool(page, 'Pen').click()
  const initial = await snapshot(page)
  const mat = await matPoint(page)
  await page.mouse.click(mat.x, mat.y)
  await expect(sheet(page)).toBeFocused()
  const before = (await sheet(page).boundingBox())!
  await page.keyboard.down('Space')
  await drag(page, mat, { x: mat.x + 40, y: mat.y + 20 })
  await page.keyboard.up('Space')
  const afterSpace = (await sheet(page).boundingBox())!
  expect(afterSpace.x - before.x).toBeCloseTo(40, 0)
  expect(afterSpace.y - before.y).toBeCloseTo(20, 0)

  await drag(page, mat, { x: mat.x + 35, y: mat.y - 25 }, 'middle')
  const afterMiddle = (await sheet(page).boundingBox())!
  expect(afterMiddle.x - afterSpace.x).toBeCloseTo(35, 0)
  expect(afterMiddle.y - afterSpace.y).toBeCloseTo(-25, 0)
  expect(await snapshot(page)).toEqual(initial)

  await sheet(page).click()
  expect((await snapshot(page)).operations).toHaveLength(1)
})

test.describe('touch targeting', () => {
  test.use({ hasTouch: true, deviceScaleFactor: 2 })

  test('taps near the toolbar focus the canvas without resizing or sampling the mat', async ({ page }) => {
    const mat = await matPoint(page)
    const color = () => host(page).evaluate((el: SketchletCanvas) => el.color)
    const before = await color()
    await tool(page, 'Eyedropper').tap()
    await page.getByRole('button', { name: 'Download PNG' }).focus()
    await page.touchscreen.tap(mat.x, mat.y)
    await expect(sheet(page)).toBeFocused()
    expect(await color()).toBe(before)
    await expect(tool(page, 'Eyedropper')).toHaveAttribute('aria-pressed', 'true')
    await tool(page, 'Pen').tap()
    const box = (await sheet(page).boundingBox())!
    await page.touchscreen.tap(box.x - 6, mat.y)
    expect((await snapshot(page)).operations).toHaveLength(0)
  })
})
