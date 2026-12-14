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

test('playground locks, downloads a PNG and resets history', async ({ page }) => {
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
  await page.locator('#reset').click()
  expect(await page.evaluate(() => document.querySelector('sketchlet-canvas')!.getDocument().operations)).toEqual([])
})

test('host page reflows at narrow and tablet widths', async ({ page }) => {
  await page.goto('/')
  await page.locator('sketchlet-canvas canvas').waitFor()
  for (const width of [320, 375, 640, 768, 1024]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})
