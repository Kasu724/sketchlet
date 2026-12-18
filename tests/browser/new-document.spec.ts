import { expect, test, type Page } from '@playwright/test'
import type { SketchletCanvas } from '../../src/contract.js'

const host = (page: Page) => page.locator('sketchlet-canvas')
const sheet = (page: Page) => host(page).locator('.viewport canvas')
const button = (page: Page, name: string) => host(page).getByRole('button', { name, exact: true })
const snapshot = (page: Page) => host(page).evaluate((el: SketchletCanvas) => el.getDocument())
const reset = (page: Page) => host(page).evaluate((el: SketchletCanvas) => el.newDocument())
const blank = { version: 1, width: 1200, height: 900, paper: true, operations: [] }
const loadEvent = { version: 1, reason: 'load', empty: true }

function recordChanges(page: Page) {
  return host(page).evaluate((el: SketchletCanvas) => {
    el.dataset.changes = '[]'
    el.addEventListener('sketchlet-change', event => {
      const changes = JSON.parse(el.dataset.changes!)
      changes.push(event.detail)
      el.dataset.changes = JSON.stringify(changes)
    })
  })
}

async function point(page: Page, x: number, y: number): Promise<[number, number]> {
  const box = (await sheet(page).boundingBox())!
  return [box.x + x * box.width, box.y + y * box.height]
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(sheet(page)).toBeVisible()
})

test('a fresh sheet resets document and view while keeping drawing settings and panel layout', async ({ page }) => {
  await host(page).evaluate((el: SketchletCanvas) => {
    el.loadDocument({ version: 6, width: 1200, height: 900, paper: true, activeLayer: 1, operations: [
      { type: 'layer', action: 'set', id: 0, key: 'visible', value: false },
      { type: 'stroke', tool: 'pen', color: '#202532', size: 30, samples: [[.5, .5, .5]] },
      { type: 'layer', action: 'set', id: 1, key: 'name', value: 'Old ink' },
      { type: 'layer', action: 'add', id: 1 },
      { type: 'layer', action: 'set', id: 2, key: 'locked', value: true },
      { type: 'layer', action: 'set', id: 1, key: 'opacity', value: 50 },
    ] })
    el.undo()
  })
  await expect(button(page, 'Redo')).toBeEnabled()
  await button(page, 'Calligraphy').click()
  await host(page).evaluate((el: SketchletCanvas) => {
    el.penSize = 67
    el.color = '#123456'
  })
  await button(page, 'Transparent ink').click()
  await button(page, 'Eraser').click()
  await button(page, 'Soft eraser').click()
  await host(page).evaluate((el: SketchletCanvas) => { el.eraserSize = 91 })
  await button(page, 'Pan').click()
  await button(page, 'Zoom in').click()
  await button(page, 'Rotate right').click()
  await button(page, 'Flip horizontally').click()
  await button(page, 'Flip vertically').click()
  await host(page).locator('.scrollbar.x').press('End')
  const propertyTab = host(page).getByRole('tab', { name: 'Tool Property', exact: true })
  await propertyTab.click()
  const rightCollapse = host(page).locator('.dock.right .pane-collapse')
  await rightCollapse.click()
  await expect(rightCollapse).toHaveAttribute('aria-expanded', 'false')
  const initialLayout = await host(page).locator('.workspace .pane').evaluateAll(panes =>
    panes.map(pane => ({ className: pane.className, style: pane.getAttribute('style') })))

  await recordChanges(page)
  await reset(page)
  expect(await snapshot(page)).toEqual(blank)
  await expect(host(page)).toHaveAttribute('data-changes', JSON.stringify([loadEvent]))
  expect(await host(page).evaluate((el: SketchletCanvas) => ({
    tool: el.tool, color: el.color, penSize: el.penSize, eraserSize: el.eraserSize,
    undo: el.undo(), redo: el.redo(), clear: el.clear(),
  }))).toEqual({ tool: 'pen', color: '#123456', penSize: 67, eraserSize: 91, undo: false, redo: false, clear: false })
  await expect(button(page, 'Pen')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Transparent ink')).toHaveAttribute('aria-pressed', 'false')
  await expect(host(page).locator('[data-id=percent]')).toHaveText('100%')
  await expect(host(page).locator('.angle')).toHaveText('0°')
  await expect(button(page, 'Flip horizontally')).toHaveAttribute('aria-pressed', 'false')
  await expect(button(page, 'Flip vertically')).toHaveAttribute('aria-pressed', 'false')
  await expect(host(page).locator('.scrollbar.x')).toHaveAttribute('aria-valuenow', '50')
  await expect(host(page).locator('.scrollbar.y')).toHaveAttribute('aria-valuenow', '50')
  await expect(propertyTab).toHaveAttribute('aria-selected', 'true')
  expect(await host(page).locator('.workspace .pane').evaluateAll(panes =>
    panes.map(pane => ({ className: pane.className, style: pane.getAttribute('style') })))).toEqual(initialLayout)

  await rightCollapse.click()
  await expect(button(page, 'Layer 1')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Show Paper')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Old ink')).toHaveCount(0)
  await expect(button(page, 'Layer 2')).toHaveCount(0)
  expect(await host(page).evaluate(async (el: SketchletCanvas) => {
    const bitmap = await createImageBitmap(await el.exportPng({ width: 40, height: 30 }))
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return Array.from(ctx.getImageData(20, 15, 1, 1).data)
  })).toEqual([255, 255, 255, 255])
  await sheet(page).click()
  expect((await snapshot(page)).operations).toMatchObject([
    { type: 'stroke', tool: 'pen', color: '#123456', size: 67, brush: { roundness: 18, angle: -30 } },
  ])
  await button(page, 'Eraser').click()
  await expect(propertyTab).toHaveAttribute('aria-selected', 'true')
  await host(page).getByRole('tab', { name: 'Sub Tool', exact: true }).click()
  await expect(button(page, 'Soft eraser')).toHaveAttribute('aria-pressed', 'true')
  await expect(host(page).getByLabel('Brush size value')).toHaveValue('91')
})

test('reset discards a held stroke and pan gesture with no late edits or stroke events', async ({ page }) => {
  await recordChanges(page)
  await page.mouse.move(...await point(page, .3, .4))
  await page.mouse.down()
  await page.mouse.move(...await point(page, .5, .4), { steps: 4 })
  expect((await snapshot(page)).operations).toHaveLength(1)
  await reset(page)
  await page.mouse.move(...await point(page, .7, .4))
  await page.mouse.up()
  expect(await snapshot(page)).toEqual(blank)
  await expect(host(page)).toHaveAttribute('data-changes', JSON.stringify([loadEvent]))

  await button(page, 'Pan').click()
  await page.mouse.move(...await point(page, .4, .4))
  await page.mouse.down()
  await page.mouse.move(...await point(page, .6, .4), { steps: 4 })
  await reset(page)
  await page.mouse.move(...await point(page, .7, .4))
  await page.mouse.up()
  await expect(host(page).locator('.scrollbar.x')).toHaveAttribute('aria-valuenow', '50')
  await expect(host(page)).toHaveAttribute('data-changes', JSON.stringify([loadEvent, loadEvent]))
  await sheet(page).click()
  expect((await snapshot(page)).operations).toHaveLength(1)
})

test('reset closes selection and transformation prompts, shortcuts, and brush overlays', async ({ page }) => {
  await button(page, 'Selection area').click()
  await button(page, 'Rectangle selection').click()
  await page.mouse.move(...await point(page, .2, .3))
  await page.mouse.down()
  await page.mouse.move(...await point(page, .4, .5), { steps: 4 })
  await page.mouse.up()
  await button(page, 'Fill selection').click()
  await button(page, 'Scale and rotate').click()
  await button(page, 'Move layer').click()
  const prompt = host(page).getByRole('dialog', { name: 'Apply transformation?' })
  await expect(prompt).toBeVisible()
  await recordChanges(page)
  await reset(page)
  await expect(prompt).toBeHidden()
  await expect(host(page).locator('.transform-overlay')).toHaveCount(0)
  await expect(host(page).locator('.selection-launcher')).toBeHidden()
  await expect(host(page).locator('.selection-ants')).toBeHidden()
  expect(await snapshot(page)).toEqual(blank)

  await button(page, 'Shortcuts').click()
  const shortcuts = host(page).locator('dialog').first()
  await expect(shortcuts).toBeVisible()
  await reset(page)
  await expect(shortcuts).toBeHidden()

  await button(page, 'G-pen').press('Shift+F10')
  const popup = host(page).locator('.preset-popup')
  await expect(popup).toBeVisible()
  await reset(page)
  await expect(popup).toBeHidden()

  await button(page, 'Brush editor').click()
  const editor = host(page).getByRole('dialog', { name: 'Sub Tool Detail' })
  await expect(editor).toBeVisible()
  await reset(page)
  await expect(editor).toBeHidden()
  await expect(host(page)).toHaveAttribute('data-changes', JSON.stringify([loadEvent, loadEvent, loadEvent, loadEvent]))
})

test('host can reset disabled or detached elements and normal document loads keep the current view and tool', async ({ page }) => {
  await button(page, 'Transparent ink').click()
  await button(page, 'Eraser').click()
  await button(page, 'Zoom in').click()
  await button(page, 'Flip horizontally').click()
  await host(page).evaluate((el: SketchletCanvas) => el.loadDocument(el.getDocument()))
  await expect(button(page, 'Eraser')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Transparent ink')).toHaveAttribute('aria-pressed', 'true')
  await expect(host(page).locator('[data-id=percent]')).toHaveText('125%')
  await expect(button(page, 'Flip horizontally')).toHaveAttribute('aria-pressed', 'true')

  await host(page).evaluate((el: SketchletCanvas) => el.setDisabled(true))
  await recordChanges(page)
  await reset(page)
  expect(await snapshot(page)).toEqual(blank)
  await expect(host(page)).toHaveAttribute('disabled', '')
  await expect(host(page)).toHaveAttribute('data-changes', JSON.stringify([loadEvent]))
  await host(page).evaluate((el: SketchletCanvas) => {
    const parent = el.parentNode!
    const next = el.nextSibling
    el.remove()
    el.setDisabled(false)
    el.newDocument()
    parent.insertBefore(el, next)
  })
  expect(await snapshot(page)).toEqual(blank)
  await expect(host(page).locator('[data-id=percent]')).toHaveText('100%')
  await expect(host(page)).toHaveAttribute('data-changes', JSON.stringify([loadEvent, loadEvent]))
  const detached = await page.evaluate(() => {
    const el = document.createElement('sketchlet-canvas')
    el.newDocument()
    return el.getDocument()
  })
  expect(detached).toEqual(blank)
})
