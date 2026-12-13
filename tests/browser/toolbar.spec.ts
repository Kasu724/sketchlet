import type { SketchletCanvas } from 'sketchlet'
import { expect, test, type Page } from '@playwright/test'

const pad = (page: Page) => page.locator('sketchlet-canvas')
const canvas = (page: Page) => pad(page).locator('canvas')
const hint = (page: Page) => pad(page).getByText('Draw here with your pen, mouse, or finger.')

test.beforeEach(async ({ page }) => {
  await page.goto('/?compact')
  await expect(canvas(page)).toBeVisible()
})

test('keyboard controls remember pen and eraser sizes and share the host settings', async ({ page }) => {
  const widget = pad(page)
  const pen = widget.getByRole('button', { name: 'Pen', exact: true })
  const eraser = widget.getByRole('button', { name: 'Eraser' })
  const slider = widget.getByRole('slider')
  const number = widget.getByRole('spinbutton')
  await expect(pen).toHaveAttribute('aria-pressed', 'true')
  await expect(eraser).toHaveAttribute('aria-pressed', 'false')
  await expect(number).toHaveAccessibleName('Pen size value')
  await expect(number).toHaveValue('6')

  await pen.focus()
  await page.keyboard.press('Tab')
  await expect(eraser).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(slider).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(number).toHaveValue('7')
  await page.keyboard.press('Tab')
  await expect(number).toBeFocused()
  await number.fill('23')
  await number.press('Enter')
  await expect(slider).toHaveValue('23')

  await eraser.focus()
  await eraser.press('Space')
  await expect(eraser).toHaveAttribute('aria-pressed', 'true')
  await expect(slider).toHaveAccessibleName('Eraser size')
  await expect(slider).toHaveValue('36')
  await expect(slider).toHaveAttribute('max', '120')
  await number.fill('150')
  await number.press('Enter')
  await expect(number).toHaveValue('120')
  await expect(slider).toHaveValue('120')
  await number.fill('')
  await number.press('Enter')
  await expect(number).toHaveValue('120')

  await pen.click()
  await expect(number).toHaveValue('23')
  await expect(slider).toHaveAttribute('max', '48')
  await eraser.click()
  await expect(number).toHaveValue('120')
  expect(await widget.evaluate((el: SketchletCanvas) => [el.penSize, el.eraserSize])).toEqual([23, 120])

  await widget.evaluate((el: SketchletCanvas) => {
    el.penSize = 13
    el.tool = 'pen'
    el.label = 'Practice sketch'
  })
  await expect(number).toHaveValue('13')
  await expect(canvas(page)).toHaveAccessibleName('Practice sketch')
})

test('palette and custom picker affect new strokes and reflect host color', async ({ page }) => {
  const widget = pad(page)
  const ink = widget.getByRole('button', { name: 'Ink' })
  const blue = widget.getByRole('button', { name: 'Blue' })
  const custom = widget.getByLabel('Custom pen color')

  await expect(ink).toHaveAttribute('aria-pressed', 'true')
  await blue.click()
  await expect(blue).toHaveAttribute('aria-pressed', 'true')
  await expect(ink).toHaveAttribute('aria-pressed', 'false')
  await expect(custom).toHaveValue('#2855d9')
  await canvas(page).click()

  await custom.fill('#aa0088')
  await expect(blue).toHaveAttribute('aria-pressed', 'false')
  await expect(custom).toHaveValue('#aa0088')
  await canvas(page).click()
  const colors = await widget.evaluate((el: SketchletCanvas) => el.getDocument().operations.map(op => op.type === 'stroke' && op.color))
  expect(colors).toEqual(['#2855d9', '#aa0088'])

  await widget.evaluate((el: SketchletCanvas) => { el.color = '#00786E' })
  await expect(custom).toHaveValue('#00786e')
  await expect(widget.getByRole('button', { name: 'Teal', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('history, the empty hint and drawing lock stay in sync with canvas focus', async ({ page }) => {
  const widget = pad(page)
  const surface = canvas(page)
  const undo = widget.getByRole('button', { name: 'Undo', exact: true })
  const clear = widget.getByRole('button', { name: 'Clear', exact: true })
  const pen = widget.getByRole('button', { name: 'Pen', exact: true })

  await expect(hint(page)).toBeVisible()
  await expect(surface).toHaveAccessibleDescription('Draw here with your pen, mouse, or finger.')
  await expect(undo).toBeDisabled()
  await expect(clear).toBeDisabled()

  const box = (await surface.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await expect(hint(page)).toBeHidden()
  await page.mouse.up()
  await expect(undo).toBeEnabled()
  await expect(clear).toBeEnabled()

  await clear.focus()
  await clear.press('Space')
  await expect(clear).toBeDisabled()
  await expect(undo).toBeEnabled()
  await expect(hint(page)).toBeVisible()
  await expect(surface).toBeFocused()

  await undo.click()
  await expect(hint(page)).toBeHidden()
  await widget.evaluate((el: SketchletCanvas) => el.setDisabled(true))
  await expect(surface).toHaveAttribute('aria-disabled', 'true')
  await expect(surface).toHaveAccessibleDescription('Drawing locked')
  await expect(widget.getByText('Drawing locked', { exact: true })).toBeVisible()
  await expect(pen).toBeDisabled()
  await expect(widget.getByRole('slider')).toBeDisabled()
  await expect(widget.getByRole('spinbutton')).toBeDisabled()
  await expect(widget.getByLabel('Custom pen color')).toBeDisabled()
  await expect(undo).toBeDisabled()
  await expect(clear).toBeDisabled()
  await surface.click()
  expect(await widget.evaluate((el: SketchletCanvas) => el.getDocument().operations.length)).toBe(1)

  await widget.evaluate((el: SketchletCanvas) => el.setDisabled(false))
  await expect(pen).toBeEnabled()
  await expect(undo).toBeEnabled()
  await expect(clear).toBeEnabled()
  await expect(widget.getByText('Drawing locked', { exact: true })).toBeHidden()
})

test('undo shortcuts are scoped to focused, non-editable controls', async ({ page }) => {
  const widget = pad(page)
  const surface = canvas(page)
  const count = () => widget.evaluate((el: SketchletCanvas) => el.getDocument().operations.length)

  await surface.click()
  await page.evaluate(() => {
    const outside = document.createElement('button')
    outside.textContent = 'Outside toolbar'
    outside.addEventListener('keydown', event => {
      outside.dataset.modified = String(event.defaultPrevented)
    })
    document.body.append(outside)
  })
  const outside = page.getByRole('button', { name: 'Outside toolbar' })
  await outside.focus()
  await outside.press('Control+z')
  expect(await count()).toBe(1)
  await expect(outside).toHaveAttribute('data-modified', 'false')

  for (const control of [widget.getByRole('spinbutton'), widget.getByRole('slider'), widget.getByLabel('Custom pen color')]) {
    await control.focus()
    await control.press('Control+z')
    expect(await count()).toBe(1)
  }
  await surface.focus()
  await surface.press('Control+Shift+z')
  expect(await count()).toBe(1)
  await surface.press('Control+z')
  expect(await count()).toBe(0)

  await surface.click()
  const pen = widget.getByRole('button', { name: 'Pen', exact: true })
  await pen.focus()
  await pen.press('Meta+z')
  expect(await count()).toBe(0)
})

test('the canvas and every toolbar control fit a narrow host and align in wide hosts', async ({ page }) => {
  const widget = pad(page)
  const layout = async (width: number) => {
    await widget.evaluate((el: SketchletCanvas, width) => {
      el.style.width = width + 'px'
      el.style.maxWidth = 'none'
    }, width)
    return widget.evaluate((el: SketchletCanvas) => {
      const root = el.shadowRoot!
      const host = el.getBoundingClientRect()
      const canvas = root.querySelector('canvas')!.getBoundingClientRect()
      const controls = [...root.querySelectorAll('button, input')].map(control => control.getBoundingClientRect())
      return {
        fits: canvas.width === host.width && canvas.height / canvas.width === 0.75 &&
          controls.every(box => box.left >= host.left && box.right <= host.right && box.width >= 24 && box.height >= 24),
        spread: Math.max(...controls.map(box => box.y)) - Math.min(...controls.map(box => box.y)),
      }
    })
  }

  await page.setViewportSize({ width: 320, height: 640 })
  const narrow = await layout(300)
  expect(narrow.fits).toBe(true)
  expect(narrow.spread).toBeGreaterThan(30)

  await page.setViewportSize({ width: 1280, height: 800 })
  const wide = await layout(940)
  expect(wide.fits).toBe(true)
  expect(wide.spread).toBeLessThan(8)
})

test('a bounded panel fits the sheet below the actual toolbar without clipping', async ({ page }) => {
  const host = pad(page)
  await canvas(page).click()
  for (const [width, height] of [[266, 308], [540, 216], [900, 360], [330, 500]]) {
    const layout = await host.evaluate((el: SketchletCanvas, [width, height]) => {
      el.setAttribute('fit', 'contain')
      el.style.width = width + 'px'
      el.style.height = height + 'px'
      const root = el.shadowRoot!
      const paper = root.querySelector('canvas')!.getBoundingClientRect()
      const bounds = el.getBoundingClientRect()
      const tools = root.querySelector('.toolbar')!.getBoundingClientRect()
      return {
        fits: paper.bottom <= bounds.bottom + 0.1 && paper.right <= bounds.right + 0.1 &&
          paper.top >= tools.bottom - 0.1 && paper.left >= bounds.left - 0.1,
        width: paper.width, height: paper.height,
        expected: Math.min(bounds.width, (bounds.height - tools.height) * 4 / 3),
        operations: el.getDocument().operations.length,
      }
    }, [width, height])
    expect(layout.fits).toBe(true)
    expect(layout.width).toBeGreaterThan(110)
    expect(layout.width).toBeCloseTo(layout.expected, 0)
    expect(layout.height).toBeCloseTo(layout.width * 0.75, 0)
    expect(layout.operations).toBe(1)
  }
  await host.evaluate((el: SketchletCanvas) => el.removeAttribute('fit'))
  await expect(canvas(page)).toHaveCSS('width', '330px')
})
