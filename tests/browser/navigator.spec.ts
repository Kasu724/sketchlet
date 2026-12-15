import { expect, test, type Locator, type Page } from '@playwright/test'
import type { SketchletCanvas } from '../../src/contract.js'

const host = (page: Page) => page.locator('sketchlet-canvas')
const sheet = (page: Page) => host(page).locator('canvas')
const overview = (page: Page) => host(page).getByRole('group', { name: 'Canvas overview', exact: true })
const paper = (page: Page) => overview(page).locator('.navigator-paper')
const button = (page: Page, name: string) => host(page).getByRole('button', { name, exact: true })
const snapshot = (page: Page) => host(page).evaluate((el: SketchletCanvas) => el.getDocument())
const point = async (target: Locator, x: number, y: number) => {
  const box = (await target.boundingBox())!
  return [box.x + x * box.width, box.y + y * box.height] as const
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/')
  await expect(overview(page)).toBeVisible()
})

test('Navigator shows the white sheet and reflects drawing, clear, undo, and document load', async ({ page }) => {
  await expect(sheet(page)).toHaveCount(1)
  await expect(paper(page)).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  const size = (await paper(page).boundingBox())!
  expect(size.width / size.height).toBeCloseTo(4 / 3, 2)
  const hasInk = () => paper(page).evaluate(async element => {
    const background = (element as HTMLElement).style.backgroundImage
    if (!background) return false
    const image = new Image()
    image.src = background.slice(5, -2)
    await image.decode()
    const copy = document.createElement('canvas')
    copy.width = image.width
    copy.height = image.height
    const context = copy.getContext('2d')!
    context.drawImage(image, 0, 0)
    // Sample the center of the expected dot in the untransformed overview.
    return context.getImageData(image.width * .25, image.height * .4, 1, 1).data[3] > 200
  })
  await expect.poll(hasInk).toBe(false)
  await host(page).evaluate((el: SketchletCanvas) => { el.penSize = 100 })
  await page.mouse.click(...await point(sheet(page), .25, .4))
  await expect.poll(hasInk).toBe(true)
  const doc = await snapshot(page)
  await button(page, 'Clear').click()
  await expect.poll(hasInk).toBe(false)
  await button(page, 'Undo').click()
  await expect.poll(hasInk).toBe(true)
  await button(page, 'Clear').click()
  await host(page).evaluate((el: SketchletCanvas, value) => el.loadDocument(value), doc)
  await expect.poll(hasInk).toBe(true)
})

test('Navigator controls and panning track rotation and flips without editing the drawing', async ({ page }) => {
  const outline = paper(page).locator('polygon')
  const zoom = host(page).getByRole('slider', { name: 'Navigator zoom', exact: true })
  const angle = host(page).getByRole('slider', { name: 'Navigator rotation', exact: true })
  const view = host(page).locator('.viewport')
  const original = await snapshot(page)
  await expect(outline).not.toHaveAttribute('points', /./)
  await button(page, 'Zoom in').click()
  await expect(zoom).toHaveAttribute('aria-valuetext', '125.0%')
  await zoom.fill('2')
  await expect(zoom).toHaveAttribute('aria-valuetext', '400.0%')
  await angle.fill('30')
  await expect(angle).toHaveAttribute('aria-valuetext', '30°')
  await expect(outline).toHaveAttribute('points', /./)
  const rotated = await outline.getAttribute('points')
  for (const name of ['horizontally', 'vertically']) {
    const flip = button(page, 'Navigator flip ' + name)
    await flip.click()
    await expect(flip).toHaveAttribute('aria-pressed', 'true')
  }
  await expect(outline).not.toHaveAttribute('points', rotated!)

  await page.mouse.click(...await point(paper(page), .76, .64))
  await page.mouse.move(...await point(paper(page), .76, .64))
  await page.mouse.down()
  await page.mouse.move(...await point(paper(page), .69, .57))
  await page.mouse.up()
  await overview(page).press('ArrowRight')
  expect(await snapshot(page)).toEqual(original)
  await page.mouse.click(...await point(view, .5, .5))
  const mark = (await snapshot(page)).operations[0]
  if (mark?.type !== 'stroke') throw Error('Expected a stroke at the panned center')
  expect(mark.samples[0][0]).toBeCloseTo(.74, 2)
  expect(mark.samples[0][1]).toBeCloseTo(.57, 2)

  await button(page, 'Navigator reset view').click()
  await expect(outline).not.toHaveAttribute('points', /./)
  await expect(zoom).toHaveAttribute('aria-valuetext', '100.0%')
  await expect(angle).toHaveAttribute('aria-valuetext', '0°')
  await expect(button(page, 'Navigator flip horizontally')).toHaveAttribute('aria-pressed', 'false')
  await expect(button(page, 'Navigator flip vertically')).toHaveAttribute('aria-pressed', 'false')
})
