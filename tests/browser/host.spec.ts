import { expect, test } from '@playwright/test'

test('the playground has a stable header before JavaScript loads', async ({ page }) => {
  await page.route('**/*', route => route.request().resourceType() === 'script' ? route.abort() : route.continue())
  await page.goto('/')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(36, 38, 42)')
  expect(await page.locator('.brand-mark').boundingBox()).toMatchObject({ width: 21, height: 21 })
  expect(await page.locator('#download svg').boundingBox()).toMatchObject({ width: 17, height: 17 })
  expect(await page.locator('sketchlet-canvas').boundingBox()).toMatchObject({ y: 46 })
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(page.viewportSize()!.height)
})

test('plain HTML host, keyboard boundaries and custom label', async ({ page }) => {
  await page.goto('/plain.html')
  await expect(page.locator('sketchlet-canvas .studio')).toBeVisible()
  const canvas = page.locator('sketchlet-canvas canvas')
  await canvas.click()
  await page.evaluate(() => {
    const pad = document.querySelector('sketchlet-canvas')!
    pad.label = 'Notebook'
    const button = document.createElement('button')
    button.id = 'outside'
    button.textContent = 'External'
    document.body.append(button)
    button.focus()
    button.addEventListener('keydown', e => {
      if (e.key === 'z') button.dataset.handled = 'yes'
    })
  })
  await expect(canvas).toHaveAttribute('aria-label', 'Notebook')
  await page.keyboard.press('Control+z')
  await expect(page.locator('#outside')).toHaveAttribute('data-handled', 'yes')
  const count = () => page.evaluate(() => document.querySelector('sketchlet-canvas')!.getDocument().operations.length)
  expect(await count()).toBe(1)
  await canvas.focus()
  await page.keyboard.press('Control+z')
  expect(await count()).toBe(0)
})

test('playground locks and downloads a PNG', async ({ page }) => {
  await page.goto('/')
  const host = page.locator('sketchlet-canvas')
  await host.locator('canvas').click()
  await page.locator('#lock-toggle').click()
  await expect(host).toHaveAttribute('disabled', '')
  await page.locator('#lock-toggle').click()
  await expect(host).not.toHaveAttribute('disabled', '')
  const download = page.waitForEvent('download')
  await page.locator('#download').click()
  const image = await download
  expect(image.suggestedFilename()).toMatch(/\.png$/)
  expect(await image.failure()).toBeNull()
})

test('playground reset requires confirmation and clears history', async ({ page }) => {
  await page.goto('/')
  const canvas = page.locator('sketchlet-canvas canvas')
  const reset = page.locator('#reset')
  const dialog = page.getByRole('dialog', { name: 'Reset canvas?' })
  const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true })
  const confirm = dialog.getByRole('button', { name: 'Reset canvas', exact: true })
  const operations = () => page.evaluate(() => document.querySelector('sketchlet-canvas')!.getDocument().operations)
  const undo = () => page.evaluate(() => document.querySelector('sketchlet-canvas')!.undo())
  const redo = () => page.evaluate(() => document.querySelector('sketchlet-canvas')!.redo())

  await canvas.click({ position: { x: 40, y: 40 } })
  await canvas.click({ position: { x: 80, y: 80 } })
  const fullDrawing = await operations()
  expect(fullDrawing).toHaveLength(2)
  expect(await undo()).toBe(true)
  const partialDrawing = await operations()
  expect(partialDrawing).toHaveLength(1)

  for (const dismiss of [() => cancel.click(), () => page.keyboard.press('Escape')]) {
    await reset.click()
    await expect(dialog).toBeVisible()
    await expect(cancel).toBeFocused()
    expect(await operations()).toEqual(partialDrawing)
    await dismiss()
    await expect(dialog).toBeHidden()
    await expect(reset).toBeFocused()
    expect(await operations()).toEqual(partialDrawing)
    expect(await undo()).toBe(true)
    expect(await operations()).toEqual([])
    expect(await redo()).toBe(true)
    expect(await redo()).toBe(true)
    expect(await operations()).toEqual(fullDrawing)
    expect(await undo()).toBe(true)
  }

  await reset.click()
  await confirm.click()
  await expect(dialog).toBeHidden()
  await expect(reset).toBeFocused()
  expect(await operations()).toEqual([])
  expect(await undo()).toBe(false)
  expect(await redo()).toBe(false)

  await canvas.click({ position: { x: 120, y: 120 } })
  const newDrawing = await operations()
  expect(newDrawing).toHaveLength(1)
  await reset.click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(reset).toBeFocused()
  expect(await operations()).toEqual(newDrawing)
})

test('host page reflows at narrow and tablet widths', async ({ page }) => {
  await page.goto('/')
  await page.locator('sketchlet-canvas canvas').waitFor()
  for (const width of [320, 375, 640, 768, 1024]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})
