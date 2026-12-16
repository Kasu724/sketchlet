import { expect, test, type Page } from '@playwright/test'
import type { SketchletCanvas } from 'sketchlet'

const host = (page: Page) => page.locator('sketchlet-canvas')
const editor = (page: Page) => host(page).getByRole('dialog', { name: 'Sub Tool Detail' })
const section = (page: Page, name: string) =>
  editor(page).locator('nav').getByRole('button', { name, exact: true }).click()
const open = (page: Page) => host(page).getByRole('button', { name: 'Brush editor', exact: true }).click()
const close = (page: Page) => editor(page).getByRole('button', { name: 'Close brush editor' }).click()
const canvas = (page: Page) => host(page).locator('canvas')
const snapshot = (page: Page) => host(page).evaluate((el: SketchletCanvas) => el.getDocument())

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(canvas(page)).toBeVisible()
})

test('compare density previews on transparency and records line direction with random angle strength', async ({ page }) => {
  await open(page)
  const win = editor(page)
  await section(page, 'Ink')
  const blend = win.getByRole('combobox', { name: 'Blending mode' })
  const preview = win.getByAltText('Brush preview')
  await expect(preview).toHaveAttribute('src', /^data:image/)
  const pixels = () => preview.evaluate(async (image: HTMLImageElement) => {
    const sample = new Image()
    sample.src = image.src
    await sample.decode()
    const sheet = document.createElement('canvas')
    sheet.width = sample.width
    sheet.height = sample.height
    const ctx = sheet.getContext('2d')!
    ctx.drawImage(sample, 0, 0)
    return [[360, 72], [390, 26]].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3])
  })
  await blend.selectOption({ label: 'Multiply' })
  await expect.poll(async () => (await pixels())[1]).toBeGreaterThan(0)
  await blend.selectOption({ label: 'Compare density' })
  await expect.poll(async () => (await pixels())[1]).toBe(0)
  expect((await pixels())[0]).toBeGreaterThan(0)

  await section(page, 'Brush tip')
  const angle = win.getByRole('combobox', { name: 'Angle dynamics' })
  await angle.selectOption({ label: 'Direction of line' })
  const random = win.getByRole('slider', { name: 'Random angle', exact: true })
  await random.fill('23')
  await expect(random).toHaveAttribute('aria-valuetext', '23%')
  await close(page)
  await canvas(page).click()
  expect((await snapshot(page)).operations[0]).toMatchObject({
    brush: { detail: { blend: 'compare-density', angleMode: 'direction', angleRandom: 41.4 } },
  })
})

test('texture pressure follows the per-impression setting and copies with brush shape', async ({ page }) => {
  await open(page)
  const win = editor(page)
  await section(page, 'Texture')
  const texture = win.getByRole('combobox', { name: 'Texture', exact: true })
  const each = win.getByRole('checkbox', { name: 'Apply by each plot' })
  const strength = win.getByRole('slider', { name: 'Texture density by pressure' })
  const readout = win.getByRole('spinbutton', { name: 'Texture density by pressure value' })
  const increase = win.getByRole('button', { name: 'Increase texture density by pressure' })
  const curve = win.locator('[role=group][aria-label="Texture pressure curve"]')
  await expect(strength).toBeDisabled()
  await expect(readout).toBeDisabled()
  await expect(increase).toBeDisabled()
  await expect(curve).toHaveAttribute('inert', '')
  await texture.selectOption('paper')
  await expect(strength).toBeDisabled()
  const density = win.getByRole('slider', { name: 'Texture density', exact: true })
  await density.fill('0')
  await each.check()
  await expect(strength).toBeDisabled()
  await density.fill('50')
  await expect(strength).toBeEnabled()
  await expect(curve).not.toHaveAttribute('inert', '')
  await strength.fill('70')
  await win.getByText('Texture pressure curve', { exact: true }).click()
  await curve.getByRole('button', { name: 'Soft' }).click()
  await each.uncheck()
  await expect(curve).toHaveAttribute('inert', '')
  await expect(strength).toBeDisabled()
  await each.check()
  await expect(strength).toHaveValue('70')
  await expect(curve.getByRole('slider', { name: 'Output at 50% pressure' })).toHaveAttribute('aria-valuenow', '75')

  await close(page)
  await host(page).locator('.presets').getByRole('button', { name: 'Marker', exact: true }).click()
  await open(page)
  await section(page, 'Brush shape')
  await win.getByRole('combobox', { name: 'Brush shape preset' }).selectOption({ label: 'G-pen' })
  await win.getByRole('button', { name: 'Apply brush shape' }).click()
  await close(page)
  await canvas(page).click()
  expect((await snapshot(page)).operations[0]).toMatchObject({
    brush: { opacity: 55, detail: {
      texture: 'paper', textureEach: true, texturePressure: 70, texturePressureCurve: [0, 0, 50, 75, 100, 100],
    } },
  })
})
