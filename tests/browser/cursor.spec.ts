import { expect, test, type Page } from '@playwright/test'
import type { SketchletCanvas } from 'sketchlet'

const host = (page: Page) => page.locator('sketchlet-canvas')
const viewport = (page: Page) => host(page).locator('.viewport')
const sheet = (page: Page) => viewport(page).locator('canvas')
const cursor = (page: Page) => viewport(page).locator('.brush-cursor')
const button = (page: Page, name: string) => host(page).getByRole('button', { name, exact: true })

const penSize = (page: Page, size: number) => host(page).evaluate((el: SketchletCanvas, value) => {
  el.penSize = value
}, size)

const cursorSize = (page: Page) => cursor(page).evaluate((el: SVGSVGElement) => {
  const { width, height } = el.getBBox()
  return { width, height }
})

test('selection tools show a lasso or a brush-size-independent crosshair', async ({ page }) => {
  await page.goto('/')
  await penSize(page, 1)
  await sheet(page).hover()
  await expect(cursor(page)).toBeVisible()
  await expect(cursor(page)).toHaveAttribute('data-shape', 'crosshair')
  const crosshair = await cursorSize(page)
  expect(crosshair.width).toBeGreaterThan(0)
  expect(crosshair.height).toBeGreaterThan(0)

  await penSize(page, 160)
  await expect(cursor(page)).toHaveAttribute('data-shape', 'round')
  await button(page, 'Selection area').click()
  await sheet(page).hover()
  await expect(cursor(page)).toBeVisible()
  await expect(cursor(page)).toHaveAttribute('data-shape', 'lasso')
  await expect(cursor(page)).toHaveCSS('pointer-events', 'none')
  await expect(sheet(page)).toHaveCSS('cursor', 'none')

  for (const name of ['Rectangle', 'Ellipse', 'Polyline']) {
    await button(page, `${name} selection`).click()
    await sheet(page).hover()
    await expect(cursor(page)).toBeVisible()
    await expect(cursor(page)).toHaveAttribute('data-shape', 'crosshair')
    expect(await cursorSize(page)).toEqual(crosshair)
  }

  await button(page, 'Lasso selection').click()
  await sheet(page).hover()
  await expect(cursor(page)).toHaveAttribute('data-shape', 'lasso')
})

test('the selection cursor follows the mat and yields to temporary tools and launcher controls', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Zoom out').click()
  await button(page, 'Zoom out').click()
  await button(page, 'Selection area').click()
  await button(page, 'Rectangle selection').click()
  await sheet(page).focus()
  await sheet(page).hover()
  await expect(cursor(page)).toBeVisible()

  await page.keyboard.down('Space')
  await expect(cursor(page)).toBeHidden()
  await expect(sheet(page)).toHaveCSS('cursor', 'grab')
  await page.keyboard.up('Space')
  await expect(cursor(page)).toBeVisible()
  await page.keyboard.down('Alt')
  await expect(cursor(page)).toBeHidden()
  await expect(sheet(page)).toHaveCSS('cursor', 'copy')
  await page.keyboard.up('Alt')
  await expect(cursor(page)).toBeVisible()

  const view = (await viewport(page).boundingBox())!
  const paper = (await sheet(page).boundingBox())!
  const matX = view.x + 12
  expect(matX).toBeLessThan(paper.x)
  await page.mouse.move(matX, view.y + view.height / 2)
  await expect(cursor(page)).toBeVisible()
  await expect(viewport(page)).toHaveCSS('cursor', 'none')

  await page.mouse.move(paper.x + paper.width * .2, paper.y + paper.height * .3)
  await page.mouse.down()
  await page.mouse.move(paper.x + paper.width * .4, paper.y + paper.height * .5, { steps: 5 })
  await page.mouse.up()
  await expect(cursor(page)).toBeVisible()
  await button(page, 'Deselect').hover()
  await expect(cursor(page)).toBeHidden()
  await page.mouse.move(paper.x + paper.width * .75, paper.y + paper.height * .25)
  await expect(cursor(page)).toBeVisible()
})

test('only the part of the thin plus beyond the paper turns white, without a halo', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Zoom out').click()
  await penSize(page, 1)
  const paper = (await sheet(page).boundingBox())!
  const x = Math.round(paper.x), y = Math.round(paper.y + paper.height / 2)
  for (const tool of ['Pen', 'Ellipse selection']) {
    if (tool === 'Ellipse selection') {
      await button(page, 'Selection area').click()
      await button(page, tool).click()
    }
    await page.mouse.move(x, y)
    await expect(cursor(page)).toHaveAttribute('data-shape', 'crosshair')
    const image = await page.screenshot({ clip: { x: x - 12, y: y - 2, width: 25, height: 5 } })
    const [outside, inside] = await page.evaluate(async png => {
      const icon = new Image()
      icon.src = 'data:image/png;base64,' + png
      await icon.decode()
      const ctx = document.createElement('canvas').getContext('2d')!
      ctx.drawImage(icon, 0, 0)
      // Sample across each horizontal arm, eight pixels from the pointer.
      return [4, 20].map(column => [1, 2, 3].map(row => ctx.getImageData(column, row, 1, 1).data[0]))
    }, image.toString('base64'))
    expect(outside[1]).toBe(255)
    expect(Math.max(outside[0], outside[2])).toBeLessThan(50)
    expect(inside).toEqual([255, 0, 255])
  }
})

test('round pen and eraser outlines switch to a single white stroke on the mat', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Zoom out').click()
  const paper = (await sheet(page).boundingBox())!
  const y = Math.round(paper.y + paper.height / 2)
  // A 41 CSS px tip puts both horizontal extrema at pixel centers.
  const size = 41 * 1200 / paper.width
  await host(page).evaluate((el: SketchletCanvas, value) => {
    el.penSize = el.eraserSize = value
  }, size)

  for (const tool of ['Pen', 'Eraser']) {
    await button(page, tool).click()
    for (const side of ['left', 'right']) {
      const x = Math.round(side === 'left' ? paper.x : paper.x + paper.width)
      await page.mouse.move(x, y)
      await expect(cursor(page)).toHaveAttribute('data-shape', 'round')
      const image = await page.screenshot({ clip: { x: x - 25, y, width: 50, height: 1 }, scale: 'css' })
      const edges = await page.evaluate(async png => {
        const icon = new Image()
        icon.src = 'data:image/png;base64,' + png
        await icon.decode()
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.drawImage(icon, 0, 0)
        return [4, 45].map(x => Array.from(ctx.getImageData(x - 1, 0, 3, 1).data).filter((_, i) => i % 4 === 0))
      }, image.toString('base64'))
      const [outside, inside] = side === 'left' ? edges : edges.reverse()
      const location = `${tool} at the ${side} paper edge`
      expect(outside[1], location).toBeGreaterThan(215)
      expect(Math.max(outside[0], outside[2]), location).toBeLessThan(115)
      expect(inside[1], location).toBeLessThan(70)
      expect(Math.min(inside[0], inside[2]), location).toBeGreaterThan(185)
    }
  }
})
