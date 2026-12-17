import { expect, test } from '@playwright/test'
import type { SketchletCanvas } from '../../src/contract.js'

test('an in-progress hex color survives studio updates and commits before drawing', async ({ page }) => {
  await page.goto('/')
  const widget = page.locator('sketchlet-canvas')
  const hex = widget.getByRole('textbox', { name: 'Hex color' })
  await hex.fill('#a1b2')
  await widget.evaluate((pad: SketchletCanvas) => { pad.penSize = 15 })
  await expect(hex).toHaveValue('#a1b2')
  await hex.press('End')
  await page.keyboard.type('c3')
  await widget.locator('canvas').click()
  const snapshot = await widget.evaluate((pad: SketchletCanvas) => pad.getDocument())
  expect(snapshot.operations).toMatchObject([{ type: 'stroke', color: '#a1b2c3', size: 15 }])
  const transparent = widget.getByRole('button', { name: 'Transparent ink' })
  await transparent.click()
  await hex.fill('#123456')
  await hex.press('Escape')
  await expect(hex).toHaveValue('#a1b2c3')
  await expect(transparent).toHaveAttribute('aria-pressed', 'true')
})

test('opening brush details again preserves the test stroke', async ({ page }) => {
  await page.goto('/')
  const widget = page.locator('sketchlet-canvas')
  const open = widget.getByRole('button', { name: 'Brush editor', exact: true })
  await open.press('Enter')
  const editor = widget.getByRole('dialog', { name: 'Sub Tool Detail' })
  const sample = editor.getByAltText('Brush preview')
  await expect(sample).toHaveAttribute('src', /^data:image/)
  const blank = await sample.getAttribute('src')
  await sample.click()
  await expect(sample).not.toHaveAttribute('src', blank!)
  const testStroke = await sample.getAttribute('src')
  await open.press('Enter')
  await expect(editor).toBeFocused()
  await expect(sample).toHaveAttribute('src', testStroke!)
  await page.keyboard.press('Escape')
  await expect(editor).toBeHidden()
  await expect(open).toBeFocused()
})

test('switching tools reuses inactive preset thumbnails and updates the edited brush', async ({ page }) => {
  await page.goto('/')
  const widget = page.locator('sketchlet-canvas')
  const pen = widget.getByRole('button', { name: 'Pen', exact: true })
  const eraser = widget.getByRole('button', { name: 'Eraser', exact: true })
  await eraser.click()
  await pen.click()
  const thumbnail = widget.getByRole('button', { name: 'G-pen', exact: true }).locator('img')
  const previous = await thumbnail.getAttribute('src')
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toDataURL
    let encodes = 0
    HTMLCanvasElement.prototype.toDataURL = function (...options) {
      if (this.width === 240 && this.height === 44) {
        document.body.dataset.presetEncodes = String(++encodes)
      }
      return encode.apply(this, options)
    }
  })
  await widget.evaluate((pad: SketchletCanvas) => { pad.penSize = 80 })
  await eraser.click()
  await pen.click()
  await expect(thumbnail).not.toHaveAttribute('src', previous!)
  // Only the outgoing preset thumbnail is encoded on each tool change.
  await expect(page.locator('body')).toHaveAttribute('data-preset-encodes', '2')
})
