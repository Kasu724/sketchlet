import { expect, test, type Locator, type Page } from '@playwright/test'

const rail = (page: Page) => page.locator('sketchlet-canvas .rail')
const tool = (page: Page, id: string) => rail(page).locator(`button[data-id="${id}"]`)
const indicator = (page: Page) => rail(page).locator('.rail-insertion')
const order = (page: Page) => rail(page).locator(':scope > button, :scope > hr')
  .evaluateAll(nodes => nodes.map(node => node.getAttribute('data-id') ?? '|'))

async function hold(page: Page, id: string) {
  const button = tool(page, id)
  await button.scrollIntoViewIfNeeded()
  const box = (await button.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
}

async function move(page: Page, target: Locator, offset: number) {
  const box = (await target.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + offset, { steps: 8 })
  await expect(indicator(page)).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(tool(page, 'pen')).toBeVisible()
})

test('rail drags insert tools within and across sections without activating their actions', async ({ page }) => {
  const initial = await order(page)
  await hold(page, 'eraser')
  await move(page, tool(page, 'pen'), 4)
  await expect(indicator(page)).not.toHaveAttribute('data-section', '')
  await page.mouse.up()
  const expected = initial.filter(id => id !== 'eraser')
  expected.splice(expected.indexOf('pen'), 0, 'eraser')
  expect(await order(page)).toEqual(expected)

  await hold(page, 'eraser')
  await move(page, tool(page, 'hand'), 30)
  await expect(indicator(page)).not.toHaveAttribute('data-section', '')
  await page.mouse.up()
  expected.splice(expected.indexOf('eraser'), 1)
  expected.splice(expected.indexOf('hand') + 1, 0, 'eraser')
  expect(await order(page)).toEqual(expected)
  await expect(tool(page, 'pen')).toHaveAttribute('aria-pressed', 'true')
  await expect(indicator(page)).toBeHidden()

  await tool(page, 'eraser').click()
  await expect(tool(page, 'eraser')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Reset panels' }).click()
  expect(await order(page)).toEqual(initial)
  await expect(tool(page, 'eraser')).toHaveAttribute('aria-pressed', 'true')
})

test('rail drags make sections at dividers and ends, and discard empty sections', async ({ page }) => {
  const initial = await order(page)
  const dividers = rail(page).locator('hr')

  await hold(page, 'panels')
  await move(page, tool(page, 'pen'), 4)
  await page.mouse.up()
  const expected = initial.slice(2)
  expected.splice(expected.indexOf('pen'), 0, 'panels')
  expect(await order(page)).toEqual(expected)

  await hold(page, 'panels')
  await move(page, dividers.first(), .5)
  await expect(indicator(page)).toHaveAttribute('data-section', '')
  await page.mouse.up()
  expected.splice(expected.indexOf('panels'), 1)
  expected.splice(expected.indexOf('|'), 0, '|', 'panels')
  expect(await order(page)).toEqual(expected)

  await hold(page, 'panels')
  await move(page, tool(page, expected[0]), -2)
  await expect(indicator(page)).toHaveAttribute('data-section', '')
  await page.mouse.up()
  expect(await order(page)).toEqual(initial)

  await hold(page, 'panels')
  await move(page, tool(page, initial[initial.length - 1]), 37)
  await expect(indicator(page)).toHaveAttribute('data-section', '')
  await page.mouse.up()
  expect(await order(page)).toEqual([...initial.slice(2), '|', 'panels'])
})

test('rail supports keyboard rearrangement and Escape cancels a drag', async ({ page }) => {
  const initial = await order(page)
  await hold(page, 'eraser')
  await move(page, tool(page, 'zoom'), 4)
  await page.keyboard.press('Escape')
  await expect(indicator(page)).toBeHidden()
  await page.mouse.up()
  expect(await order(page)).toEqual(initial)
  await expect(tool(page, 'pen')).toHaveAttribute('aria-pressed', 'true')

  const eraser = tool(page, 'eraser')
  await eraser.press('Alt+ArrowUp')
  const expected = initial.filter(id => id !== 'eraser')
  expected.splice(initial.indexOf('eraser') - 1, 0, 'eraser')
  expect(await order(page)).toEqual(expected)
  await expect(eraser).toBeFocused()
  await expect(rail(page).locator('.rail-status')).toContainText('Eraser moved')

  await eraser.press('Alt+Shift+ArrowUp')
  expected.splice(expected.indexOf('eraser'), 1)
  const drawGroup = expected.lastIndexOf('|', expected.indexOf('pen'))
  expected.splice(drawGroup, 0, '|', 'eraser')
  expect(await order(page)).toEqual(expected)
})
