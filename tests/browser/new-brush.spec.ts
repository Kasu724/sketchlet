import { expect, test, type Page } from '@playwright/test'
import type { SketchletCanvas } from 'sketchlet'

const host = (page: Page) => page.locator('sketchlet-canvas')
const button = (page: Page, name: string) => host(page).getByRole('button', { name, exact: true })
const preset = (page: Page, name: string) => host(page).locator('.presets').getByRole('button', { name, exact: true })
const form = (page: Page) => host(page).getByRole('form', { name: 'New brush' })
const nameInput = (page: Page) => form(page).getByRole('textbox', { name: 'Preset name' })
const editor = (page: Page) => host(page).getByRole('dialog', { name: 'Sub Tool Detail' })
const section = (page: Page, name: string) => editor(page).locator('nav').getByRole('button', { name, exact: true })
const slider = (page: Page, name: string) => editor(page).getByRole('slider', { name, exact: true })
const openDynamics = async (page: Page, name: string) => {
  await editor(page).getByRole('button', { name, exact: true }).click()
  return host(page).getByRole('dialog', { name, exact: true })
}
const canvas = (page: Page) => host(page).locator('canvas')
const snapshot = (page: Page) => host(page).evaluate((pad: SketchletCanvas) => pad.getDocument())

async function penLine(page: Page) {
  return canvas(page).evaluate((sheet: HTMLCanvasElement) => {
    const { x, y, width, height } = sheet.getBoundingClientRect()
    const fire = (type: string, fraction: number, pressure: number) => sheet.dispatchEvent(new PointerEvent(type, {
      pointerType: 'pen', pointerId: 12, isPrimary: true, pressure, buttons: type === 'pointerup' ? 0 : 1,
      clientX: x + width * fraction, clientY: y + height * .5,
    }))
    fire('pointerdown', .1, .25)
    for (let i = 1; i <= 32; i++) fire('pointermove', .1 + i * .025, i < 16 ? .25 : .85)
    fire('pointerup', .9, 0)

    const context = sheet.getContext('2d')!
    return [.3, .7].map(fraction => {
      const { data } = context.getImageData(Math.floor(sheet.width * fraction), 0, 1, sheet.height)
      const alpha = data[4 * Math.floor(sheet.height / 2) + 3]
      const coverage = data.reduce((sum, value, i) => i % 4 === 3 ? sum + value : sum, 0)
      return { alpha, coverage }
    })
  })
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(preset(page, 'G-pen')).toBeVisible()
})

test('new brush rejects blank and duplicate names and can be cancelled', async ({ page }) => {
  const before = await snapshot(page)
  await button(page, 'New brush').click()
  const input = nameInput(page)
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('Custom brush')
  for (const invalid of ['   ', '  g-PeN  ']) {
    await input.fill(invalid)
    await input.press('Enter')
    await expect(input).toBeVisible()
    await expect(form(page).getByRole('alert')).not.toBeEmpty()
  }
  await input.fill('Cancelled brush')
  await form(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(form(page)).toBeHidden()
  await expect(preset(page, 'Cancelled brush')).toHaveCount(0)
  await expect(preset(page, 'G-pen')).toHaveAttribute('aria-pressed', 'true')
  await expect(editor(page)).toBeHidden()
  expect(await snapshot(page)).toEqual(before)
})

test('creating a pen starts with fresh settings even from a locked imported brush', async ({ page }) => {
  await canvas(page).click()
  const before = await snapshot(page)

  // One sampled 2 × 1 ABR tip makes inherited material visible in the saved stroke.
  const abr = Buffer.alloc(46)
  abr.writeUInt16BE(1, 0)
  abr.writeUInt16BE(1, 2)
  abr.writeUInt16BE(2, 4)
  abr.writeUInt32BE(36, 6)
  abr.writeUInt16BE(25, 14)
  abr.writeUInt32BE(1, 33)
  abr.writeUInt32BE(2, 37)
  abr.writeUInt16BE(8, 41)
  abr[44] = 255
  await host(page).locator('.imports input').setInputFiles({
    name: 'Sample.abr', mimeType: 'application/octet-stream', buffer: abr,
  })
  await expect(preset(page, 'Sample 1')).toHaveAttribute('aria-pressed', 'true')
  const lock = button(page, 'Lock brush settings')
  await lock.click()
  await button(page, 'Brush editor').click()
  await slider(page, 'Brush size').fill('70')
  await section(page, 'Ink').click()
  const opacity = await openDynamics(page, 'Opacity Dynamics')
  const opacityPressure = opacity.getByRole('checkbox', { name: 'Pen pressure' })
  const opacityMinimum = opacity.getByRole('slider', { name: 'Pen pressure minimum' })
  await opacityPressure.check()
  await opacityMinimum.fill('33')
  await page.keyboard.press('Escape')
  await button(page, 'Close brush editor').click()

  await button(page, 'New brush').click()
  await form(page).getByRole('button', { name: 'Create' }).click()
  await expect(editor(page)).toBeVisible()
  await expect(preset(page, 'Custom brush')).toHaveAttribute('aria-pressed', 'true')
  await expect(lock).toHaveAttribute('aria-pressed', 'false')
  expect(await snapshot(page)).toEqual(before)
  await section(page, 'Brush Size').click()
  await expect(slider(page, 'Brush size')).toHaveValue('6')
  const size = await openDynamics(page, 'Brush Size Dynamics')
  await expect(size.getByRole('checkbox', { name: 'Pen pressure' })).toBeChecked()
  const minimum = size.getByRole('slider', { name: 'Pen pressure minimum' })
  await minimum.fill('60')
  await minimum.fill('0')
  await page.keyboard.press('Escape')
  await section(page, 'Ink').click()
  await openDynamics(page, 'Opacity Dynamics')
  await expect(opacityPressure).not.toBeChecked()
  await expect(opacityMinimum).toBeDisabled()
  await page.keyboard.press('Escape')
  await section(page, 'Brush shape').click()
  await expect(editor(page).getByRole('combobox', { name: 'Tip shape' })).toHaveValue('round')
  await button(page, 'Close brush editor').click()

  await button(page, 'New brush').click()
  await expect(nameInput(page)).toHaveValue(/^Custom brush.+/)
  await form(page).getByRole('button', { name: 'Cancel' }).click()
  await penLine(page)
  const stroke = (await snapshot(page)).operations.at(-1)
  expect(stroke).toMatchObject({ tool: 'pen', size: 6, brush: { opacity: 100, roundness: 100, pressure: true } })
  expect(stroke).not.toHaveProperty('brush.tip')
  expect(stroke).toHaveProperty('brush.detail.pressureCurve', [0, 25, 50, 75, 100])
})

test('a new eraser has its own defaults and stays in the eraser list', async ({ page }) => {
  await button(page, 'Eraser').click()
  await preset(page, 'Soft eraser').click()
  await button(page, 'New brush').click()
  await expect(nameInput(page)).toHaveValue('Custom eraser')
  await nameInput(page).fill('  Clean edge  ')
  await nameInput(page).press('Enter')
  await expect(editor(page)).toBeVisible()
  await expect(preset(page, 'Clean edge')).toHaveAttribute('aria-pressed', 'true')
  await expect(slider(page, 'Brush size')).toHaveValue('36')
  const size = await openDynamics(page, 'Brush Size Dynamics')
  await expect(size.getByRole('checkbox', { name: 'Pen pressure' })).toBeChecked()
  await page.keyboard.press('Escape')
  await button(page, 'Close brush editor').click()
  await button(page, 'Pen').click()
  await expect(preset(page, 'Clean edge')).toHaveCount(0)
  await button(page, 'Eraser').click()
  await expect(preset(page, 'Clean edge')).toHaveAttribute('aria-pressed', 'true')
})

test('Marker varies opacity with pen pressure up to its 55% ceiling', async ({ page }) => {
  await preset(page, 'Marker').click()
  const [light, firm] = await penLine(page)
  expect(firm.alpha).toBeGreaterThan(light.alpha * 2)
  expect(firm.alpha).toBeGreaterThan(75)
  expect(firm.alpha).toBeLessThanOrEqual(145)
  expect((await snapshot(page)).operations[0]).toMatchObject({
    brush: { opacity: 55, pressure: true, detail: { opacityPressure: 100 } },
  })
})

for (const name of ['Hard eraser', 'Soft eraser']) {
  test(`${name} removes more ink with firmer pen pressure`, async ({ page }) => {
    const baseline = await host(page).evaluate((pad: SketchletCanvas) => {
      pad.loadDocument({ version: 2, width: 1200, height: 900, operations: [
        { type: 'stroke', tool: 'pen', color: '#202532', size: 140, samples: [[.1, .5, .5], [.9, .5, .5]],
          brush: { opacity: 100, flow: 100, hardness: 100, roundness: 100, spacing: 10, angle: 0, pressure: false } },
      ] })
      const sheet = pad.shadowRoot!.querySelector('canvas')!
      const context = sheet.getContext('2d')!
      return [.3, .7].map(fraction => {
        const { data } = context.getImageData(Math.floor(sheet.width * fraction), 0, 1, sheet.height)
        return data.reduce((sum, value, i) => i % 4 === 3 ? sum + value : sum, 0)
      })
    })
    await button(page, 'Eraser').click()
    await preset(page, name).click()
    const [light, firm] = await penLine(page)
    const lightRemoved = baseline[0] - light.coverage
    const firmRemoved = baseline[1] - firm.coverage
    expect(lightRemoved).toBeGreaterThan(0)
    expect(firmRemoved).toBeGreaterThan(lightRemoved * 1.4)
    expect((await snapshot(page)).operations.at(-1)).toMatchObject({ tool: 'eraser', brush: { pressure: true } })
  })
}
