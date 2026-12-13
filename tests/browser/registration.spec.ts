import { expect, test } from '@playwright/test'

test('the playground registers an isolated canvas', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('sketchlet-canvas canvas')).toBeVisible()
  expect(await page.evaluate(() => {
    const host = document.querySelector('sketchlet-canvas')!
    return !!host.shadowRoot && !host.querySelector('canvas')
  })).toBe(true)
})
