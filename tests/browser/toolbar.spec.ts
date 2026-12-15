import type { SketchletCanvas } from 'sketchlet'
import { expect, test, type Page } from '@playwright/test'

const pad = (page: Page) => page.locator('sketchlet-canvas')
const canvas = (page: Page) => pad(page).locator('canvas')
const button = (page: Page, name: string) => pad(page).getByRole('button', { name, exact: true })
const operations = (page: Page) => pad(page).evaluate((el: SketchletCanvas) => el.getDocument().operations)

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(canvas(page)).toBeVisible()
})

test('keyboard edits stay with each brush and reflect host settings', async ({ page }) => {
  const widget = pad(page)
  const pen = button(page, 'Pen')
  const eraser = button(page, 'Eraser')
  const slider = widget.getByRole('slider', { name: 'Brush size', exact: true })
  const size = widget.getByRole('spinbutton', { name: 'Brush size value' })

  await expect(pen).toHaveAttribute('aria-pressed', 'true')
  await expect(size).toHaveValue('6')
  await slider.focus()
  await page.keyboard.press('Tab')
  await expect(size).toBeFocused()
  await size.fill('123.4')
  await size.press('Enter')
  await expect(slider).toHaveAttribute('aria-valuetext', '123.4px')

  await eraser.focus()
  await eraser.press('Space')
  await expect(eraser).toHaveAttribute('aria-pressed', 'true')
  await expect(canvas(page)).toBeFocused()
  await expect(size).toHaveValue('36')
  await size.fill('2500')
  await size.press('Enter')
  await expect(size).toHaveValue('2000')
  await size.fill('')
  await size.press('Enter')
  await expect(size).toHaveValue('2000')
  expect(await widget.evaluate((el: SketchletCanvas) => [el.penSize, el.eraserSize])).toEqual([123.4, 2000])

  await pen.click()
  await expect(size).toHaveValue('123.4')
  await widget.evaluate((el: SketchletCanvas) => {
    el.eraserSize = 0.7
    el.tool = 'eraser'
  })
  await expect(eraser).toHaveAttribute('aria-pressed', 'true')
  await expect(slider).toHaveAttribute('aria-valuetext', '0.7px')
})

test('palette and custom picker affect new strokes and reflect host color', async ({ page }) => {
  const widget = pad(page)
  const blue = button(page, 'Blue')
  const custom = widget.getByLabel('Custom pen color')

  await expect(button(page, 'Ink')).toHaveAttribute('aria-pressed', 'true')
  await blue.click()
  await expect(blue).toHaveAttribute('aria-pressed', 'true')
  await expect(custom).toHaveValue('#2855d9')
  await canvas(page).click()

  await custom.fill('#aa0088')
  await expect(blue).toHaveAttribute('aria-pressed', 'false')
  await expect(widget.getByLabel('Hex color')).toHaveValue('#aa0088')
  await canvas(page).click()
  expect(await operations(page)).toMatchObject([
    { type: 'stroke', color: '#2855d9' },
    { type: 'stroke', color: '#aa0088' },
  ])

  await widget.evaluate((el: SketchletCanvas) => { el.color = '#00786E' })
  await expect(custom).toHaveValue('#00786e')
  await expect(button(page, 'Teal')).toHaveAttribute('aria-pressed', 'true')
})

test('clear and undo return focus to the canvas and drawing lock preserves history', async ({ page }) => {
  const widget = pad(page)
  const surface = canvas(page)
  const undo = button(page, 'Undo')
  const redo = button(page, 'Redo')
  const clear = button(page, 'Clear')
  const lockNotice = widget.getByText('Drawing locked', { exact: true })

  await expect(undo).toBeDisabled()
  await expect(redo).toBeDisabled()
  await expect(clear).toBeDisabled()
  await surface.click()
  const original = await operations(page)

  await clear.focus()
  await clear.press('Space')
  await expect(surface).toBeFocused()
  await expect(clear).toBeDisabled()
  await expect(undo).toBeEnabled()
  expect(await operations(page)).toMatchObject([...original, { type: 'clear' }])
  await undo.click()
  await expect(surface).toBeFocused()
  await expect(clear).toBeEnabled()
  expect(await operations(page)).toEqual(original)

  await widget.evaluate((el: SketchletCanvas) => el.setDisabled(true))
  await expect(surface).toHaveAttribute('aria-disabled', 'true')
  await expect(surface).toHaveAttribute('tabindex', '-1')
  await expect(lockNotice).toBeVisible()
  await expect(widget.locator('button[data-id=undo]')).toBeDisabled()
  await expect(widget.locator('button[data-id=redo]')).toBeDisabled()
  await expect(widget.locator('button[data-id=clear]')).toBeDisabled()
  const box = (await surface.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  expect(await operations(page)).toEqual(original)

  await widget.evaluate((el: SketchletCanvas) => el.setDisabled(false))
  await expect(lockNotice).toBeHidden()
  await expect(surface).toHaveAttribute('tabindex', '0')
  await expect(undo).toBeEnabled()
  await expect(clear).toBeEnabled()
  await expect(redo).toBeEnabled()
  await redo.click()
  await expect(surface).toBeFocused()
  await expect(redo).toBeDisabled()
  await expect(clear).toBeDisabled()
  expect(await operations(page)).toEqual([...original, { type: 'clear' }])
})

test('undo shortcuts act on the canvas and leave panel controls alone', async ({ page }) => {
  const widget = pad(page)
  const surface = canvas(page)
  await surface.click()
  const original = await operations(page)

  for (const control of [
    widget.getByRole('spinbutton', { name: 'Brush size value' }),
    widget.getByRole('slider', { name: 'Brush size', exact: true }),
    widget.getByLabel('Hex color'),
    button(page, 'Pen'),
  ]) {
    await control.focus()
    await expect(control).toBeFocused()
    await control.press('Control+z')
    expect(await operations(page)).toEqual(original)
  }
  await surface.focus()
  await surface.press('Control+Shift+z')
  expect(await operations(page)).toEqual(original)
  await surface.press('Meta+z')
  await expect(surface).toBeFocused()
  await expect(surface).toHaveCSS('outline-style', 'none')
  expect(await operations(page)).toEqual([])
})

test('redo shortcuts restore undone strokes only on the focused canvas and new ink discards redo', async ({ page }) => {
  const surface = canvas(page)
  const redo = button(page, 'Redo')
  await surface.click()
  const first = await operations(page)
  await surface.click({ position: { x: 42, y: 42 } })
  const both = await operations(page)
  await surface.press('Control+z')
  await surface.press('Control+z')
  expect(await operations(page)).toEqual([])
  await expect(redo).toBeEnabled()
  const field = pad(page).getByLabel('Hex color')
  await field.press('Control+Shift+z')
  await field.press('Control+y')
  expect(await operations(page)).toEqual([])
  await surface.press('Control+Shift+z')
  expect(await operations(page)).toEqual(first)
  await surface.press('Control+y')
  expect(await operations(page)).toEqual(both)
  await expect(redo).toBeDisabled()
  await surface.press('Meta+z')
  await surface.press('Meta+Shift+z')
  expect(await operations(page)).toEqual(both)
  await surface.press('Control+z')
  await surface.click({ position: { x: 80, y: 55 } })
  await expect(redo).toBeDisabled()
  expect(await operations(page)).not.toEqual(both)
})

test('a bounded Studio host keeps its canvas and history controls in view across sizes', async ({ page }) => {
  const widget = pad(page)
  await canvas(page).click()
  const original = await operations(page)

  for (const [width, height] of [[300, 308], [540, 216], [900, 360], [330, 500]]) {
    await widget.evaluate((el: SketchletCanvas, [width, height]) => {
      el.style.width = width + 'px'
      el.style.height = height + 'px'
    }, [width, height])
    const sheet = (await canvas(page).boundingBox())!
    const stage = (await widget.locator('.viewport').boundingBox())!
    const toolbar = (await widget.getByRole('group', { name: 'Canvas controls' }).boundingBox())!

    expect(sheet.width).toBeGreaterThan(100)
    expect(sheet.height).toBeCloseTo(sheet.width * 0.75, 0)
    expect(sheet.x).toBeGreaterThanOrEqual(stage.x)
    expect(sheet.x + sheet.width).toBeLessThanOrEqual(stage.x + stage.width)
    expect(sheet.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height)
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(stage.y + stage.height)
    for (const name of ['Undo', 'Redo', 'Clear']) {
      const control = (await button(page, name).boundingBox())!
      expect(control.x).toBeGreaterThanOrEqual(toolbar.x)
      expect(control.x + control.width).toBeLessThanOrEqual(toolbar.x + toolbar.width)
      expect(control.width).toBeGreaterThanOrEqual(24)
      expect(control.height).toBeGreaterThanOrEqual(24)
    }
    expect(await operations(page)).toEqual(original)
  }
})
