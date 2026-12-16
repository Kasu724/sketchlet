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

test('RGB fields and the custom picker affect new strokes and reflect host color', async ({ page }) => {
  const widget = pad(page)
  const red = widget.getByRole('spinbutton', { name: 'Red' })
  const green = widget.getByRole('spinbutton', { name: 'Green' })
  const blue = widget.getByRole('spinbutton', { name: 'Blue' })
  const custom = widget.getByLabel('Custom pen color')
  const hex = widget.getByLabel('Hex color')
  const hue = widget.getByRole('slider', { name: 'Hue' })

  await expect(widget.locator('.color-panel button')).toHaveCount(2)
  await expect(red).toHaveValue('32')
  await expect(green).toHaveValue('37')
  await expect(blue).toHaveValue('50')
  await red.click()
  await expect(red).toBeFocused()
  await page.keyboard.type('40')
  await expect(red).toHaveValue('40')
  await red.press('Enter')
  await green.fill('84.6')
  await green.press('Tab')
  await expect(blue).toBeFocused()
  await page.keyboard.type('217')
  await canvas(page).click()
  await expect(custom).toHaveValue('#2855d9')
  await expect(hex).toHaveValue('#2855d9')
  await expect(hue).toHaveAttribute('aria-valuenow', '224')

  await custom.fill('#aa0088')
  await expect(hex).toHaveValue('#aa0088')
  await expect(red).toHaveValue('170')
  await expect(green).toHaveValue('0')
  await expect(blue).toHaveValue('136')
  await canvas(page).click()
  expect(await operations(page)).toMatchObject([
    { type: 'stroke', color: '#2855d9' },
    { type: 'stroke', color: '#aa0088' },
  ])

  await widget.evaluate((el: SketchletCanvas) => { el.color = '#00786E' })
  await expect(custom).toHaveValue('#00786e')
  await expect(red).toHaveValue('0')
  await expect(green).toHaveValue('120')
  await expect(blue).toHaveValue('110')

  await hex.fill('#123456')
  await hex.press('Enter')
  await expect(red).toHaveValue('18')
  await expect(green).toHaveValue('52')
  await expect(blue).toHaveValue('86')
})

test('RGB edits clamp on commit and can be discarded without changing the ink', async ({ page }) => {
  const widget = pad(page)
  const red = widget.getByRole('spinbutton', { name: 'Red' })
  const green = widget.getByRole('spinbutton', { name: 'Green' })
  const blue = widget.getByRole('spinbutton', { name: 'Blue' })
  const hex = widget.getByLabel('Hex color')
  const ink = button(page, 'Transparent ink')

  await red.fill('300')
  await widget.evaluate((el: SketchletCanvas) => { el.color = '#012345' })
  await expect(red).toHaveValue('300')
  await expect(green).toHaveValue('35')
  await red.press('Enter')
  await expect(red).toHaveValue('255')
  await expect(hex).toHaveValue('#ff2345')
  await green.fill('-8')
  await green.press('Enter')
  await expect(green).toHaveValue('0')
  await expect(hex).toHaveValue('#ff0045')

  await ink.click()
  await blue.fill('')
  await blue.press('Tab')
  await expect(blue).toHaveValue('69')
  await blue.fill('12')
  await blue.press('Escape')
  await expect(blue).toHaveValue('69')
  await expect(hex).toHaveValue('#ff0045')
  await expect(ink).toHaveAttribute('aria-pressed', 'true')

  await blue.fill('55')
  await blue.press('Enter')
  await expect(hex).toHaveValue('#ff0037')
  await expect(ink).toHaveAttribute('aria-pressed', 'false')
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

test('panel clicks enable canvas shortcuts and clicking the Sketchlet header suspends them', async ({ page }) => {
  const widget = pad(page)
  const zoom = widget.locator('[data-id=percent]')
  const preset = button(page, 'Calligraphy')
  const flip = button(page, 'Navigator flip horizontally')
  const layer = button(page, 'Layer 1')
  const brand = page.getByRole('heading', { name: 'Sketchlet', exact: true })
  await canvas(page).click()
  const original = await operations(page)

  await brand.click()
  await preset.click()
  await expect(preset).toHaveAttribute('aria-pressed', 'true')
  await expect(canvas(page)).toBeFocused()
  await page.keyboard.press('Control+=')
  await expect(zoom).toHaveText('125%')

  await flip.click()
  await expect(flip).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Control+-')
  await expect(zoom).toHaveText('100%')

  await layer.click()
  await page.keyboard.press('Control+z')
  expect(await operations(page)).toEqual([])
  await page.keyboard.press('Control+Shift+z')
  expect(await operations(page)).toEqual(original)

  await brand.click()
  await expect(canvas(page)).not.toBeFocused()
  await page.keyboard.press('Control+=')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('e')
  await expect(zoom).toHaveText('100%')
  await expect(button(page, 'Pen')).toHaveAttribute('aria-pressed', 'true')
  expect(await operations(page)).toEqual(original)

  // The center of the layer stack is empty below the single layer row.
  await widget.getByRole('list', { name: 'Layer stack', exact: true }).click()
  await page.keyboard.press('e')
  await expect(button(page, 'Eraser')).toHaveAttribute('aria-pressed', 'true')

  await widget.getByRole('slider', { name: 'Brush size', exact: true }).click()
  await page.keyboard.press('Control+Shift++')
  await expect(zoom).toHaveText('125%')
  await page.keyboard.press('Control+0')
  await expect(zoom).toHaveText('100%')
  await page.keyboard.press('b')
  await expect(button(page, 'Pen')).toHaveAttribute('aria-pressed', 'true')
})

test('text and numeric panel fields keep native undo and redo', async ({ page }) => {
  const widget = pad(page)
  const surface = canvas(page)
  const hex = widget.getByLabel('Hex color')
  const size = widget.getByRole('spinbutton', { name: 'Brush size value' })
  await surface.click()
  const first = await operations(page)
  await surface.click({ position: { x: 42, y: 42 } })
  await page.keyboard.press('Control+z')
  expect(await operations(page)).toEqual(first)

  for (const [field, key] of [[hex, 'e'], [size, '8']] as const) {
    const original = await field.inputValue()
    await field.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press(key)
    await expect(field).toHaveValue(key)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(field).toHaveValue(original)
    expect(await operations(page)).toEqual(first)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    expect(await operations(page)).toEqual(first)
    await page.keyboard.press('ControlOrMeta+y')
    expect(await operations(page)).toEqual(first)
    await expect(field).toHaveValue(key)
  }
  await expect(button(page, 'Pen')).toHaveAttribute('aria-pressed', 'true')
})

test('redo shortcuts restore undone strokes and new ink discards redo', async ({ page }) => {
  const surface = canvas(page)
  const redo = button(page, 'Redo')
  await surface.click()
  const first = await operations(page)
  await surface.click({ position: { x: 42, y: 42 } })
  const both = await operations(page)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  expect(await operations(page)).toEqual([])
  await expect(redo).toBeEnabled()
  await page.keyboard.press('Control+Shift+z')
  expect(await operations(page)).toEqual(first)
  await page.keyboard.press('Control+y')
  expect(await operations(page)).toEqual(both)
  await expect(redo).toBeDisabled()
  await page.keyboard.press('Meta+z')
  expect(await operations(page)).toEqual(first)
  await expect(surface).toBeFocused()
  await expect(surface).toHaveCSS('outline-style', 'none')
  await page.keyboard.press('Meta+Shift+z')
  expect(await operations(page)).toEqual(both)
  await page.keyboard.press('Control+z')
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

test('pressing a disabled panel button restores shortcuts without activating it', async ({ page }) => {
  const zoom = pad(page).locator('[data-id=percent]')
  for (const name of ['Undo', 'Delete layer']) {
    await page.locator('.site-header').click()
    const disabled = button(page, name)
    await expect(disabled).toBeDisabled()
    await disabled.click({ force: true })
    await page.keyboard.press('Control+=')
    await expect(zoom).toHaveText('125%')
    await page.keyboard.press('Control+0')
    expect(await operations(page)).toEqual([])
  }
})
