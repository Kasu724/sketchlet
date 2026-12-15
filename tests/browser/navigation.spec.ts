import { expect, test, type Page } from '@playwright/test'
import type { SketchletCanvas } from '../../src/contract.js'

const host = (page: Page) => page.locator('sketchlet-canvas')
const view = (page: Page) => host(page).locator('.viewport')
const sheet = (page: Page) => view(page).locator('canvas')
const button = (page: Page, name: string) => host(page).getByRole('button', { name, exact: true })
const snapshot = (page: Page) => host(page).evaluate((el: SketchletCanvas) => el.getDocument())

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(sheet(page)).toBeVisible()
})

test('the two scrollbars pan, page, and follow the rotated view without touching history', async ({ page }) => {
  await sheet(page).click()
  const before = await snapshot(page)
  const viewport = (await view(page).boundingBox())!
  for (const axis of ['x', 'y'] as const) {
    const bar = host(page).locator('.scrollbar.' + axis)
    const thumb = bar.locator('b')
    const size = axis === 'x' ? 'width' : 'height'
    await expect(bar).toHaveAttribute('aria-valuenow', '50')
    const initial = (await thumb.boundingBox())!
    const start = (await sheet(page).boundingBox())!
    const point = { x: initial.x + initial.width / 2, y: initial.y + initial.height / 2 }
    await page.mouse.move(point.x, point.y)
    await page.mouse.down()
    point[axis] += 40
    await page.mouse.move(point.x, point.y)
    await page.mouse.up()
    expect((await sheet(page).boundingBox())![axis]).toBeLessThan(start[axis] - 40)
    await bar.press('Home')
    await expect(bar).toHaveAttribute('aria-valuenow', '0')
    expect(Math.abs((await sheet(page).boundingBox())![axis] - viewport[axis] - viewport[size] * .75)).toBeLessThan(1)
    await bar.locator('i').last().click()
    expect(Number(await bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0)
    await bar.press('PageDown')
    expect(Number(await bar.getAttribute('aria-valuenow'))).toBeGreaterThan(20)
    await bar.press('End')
    await expect(bar).toHaveAttribute('aria-valuenow', '100')
    await button(page, 'Zoom in').click()
    expect((await thumb.boundingBox())![size]).toBeLessThan(initial[size])
    await button(page, 'Rotate right').click()
    await sheet(page).press('Control+0')
    await expect(bar).toHaveAttribute('aria-valuenow', '50')
  }
  expect(await snapshot(page)).toEqual(before)
})

test('zoom shortcuts, wheel and horizontal zoom drag anchor to the pointer after rotation and flipping', async ({ page }) => {
  await button(page, 'Rotate right').click()
  await button(page, 'Flip horizontally').click()
  const rect = (await view(page).boundingBox())!
  const x = Math.round(rect.x + rect.width * .62)
  const y = Math.round(rect.y + rect.height * .38)
  await page.mouse.click(x, y)
  await page.keyboard.press('Control+=')
  await page.mouse.click(x, y)
  const wheel = (ctrlKey: boolean, shiftKey = false) => view(page).evaluate((el, args) =>
    !el.dispatchEvent(new WheelEvent('wheel', { cancelable: true, deltaY: -100, ...args })),
  { clientX: x, clientY: y, ctrlKey, shiftKey })
  expect(await wheel(true)).toBe(true)
  await page.mouse.click(x, y)
  await page.keyboard.press('z')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 80, y, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.press('b')
  await page.mouse.click(x, y)
  const strokes = (await snapshot(page)).operations
  expect(strokes).toHaveLength(4)
  const points = strokes.map(op => {
    if (op.type !== 'stroke') throw Error('expected a stroke')
    return op.samples[0]
  })
  for (const point of points.slice(1)) {
    expect(Math.abs(point[0] - points[0][0])).toBeLessThan(.001)
    expect(Math.abs(point[1] - points[0][1])).toBeLessThan(.001)
  }
  const start = (await sheet(page).boundingBox())!
  expect(await wheel(false)).toBe(true)
  expect(await wheel(false, true)).toBe(true)
  const after = (await sheet(page).boundingBox())!
  expect(after.x - start.x).toBeCloseTo(100, 0)
  expect(after.y - start.y).toBeCloseTo(100, 0)
  await page.locator('#download').focus()
  expect(await wheel(false)).toBe(false)
  expect((await snapshot(page)).operations).toEqual(strokes)
})
