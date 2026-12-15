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
  expect(initial).toEqual([
    'zoom', 'hand', 'rotate', 'move', 'selection', '|',
    'pen', 'eraser', 'picker', 'fill', 'figure',
  ])
  const dividers = rail(page).locator('hr')
  const withoutZoom = initial.slice(1)

  await hold(page, 'zoom')
  await move(page, dividers.first(), .5)
  await expect(indicator(page)).toHaveAttribute('data-section', '')
  await page.mouse.up()
  const atDivider = [...withoutZoom]
  atDivider.splice(atDivider.indexOf('|'), 0, '|', 'zoom')
  expect(await order(page)).toEqual(atDivider)

  await hold(page, 'zoom')
  await move(page, tool(page, 'pen'), 4)
  await expect(indicator(page)).not.toHaveAttribute('data-section', '')
  await page.mouse.up()
  const withDrawingTools = [...withoutZoom]
  withDrawingTools.splice(withDrawingTools.indexOf('pen'), 0, 'zoom')
  expect(await order(page)).toEqual(withDrawingTools)

  await hold(page, 'zoom')
  await move(page, tool(page, 'hand'), -2)
  await expect(indicator(page)).toHaveAttribute('data-section', '')
  await page.mouse.up()
  expect(await order(page)).toEqual(['zoom', '|', ...withoutZoom])

  await hold(page, 'zoom')
  await move(page, tool(page, 'figure'), 37)
  await expect(indicator(page)).toHaveAttribute('data-section', '')
  await page.mouse.up()
  expect(await order(page)).toEqual([...withoutZoom, '|', 'zoom'])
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

test('a wider tools pane wraps groups, supports reordering, floating and docking', async ({ page }) => {
  const pane = page.locator('.tools-pane')
  const drag = async (target: Locator, x: number, y: number) => {
    const bounds = (await target.boundingBox())!
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 10 })
    await page.mouse.up()
  }
  const initial = (await pane.boundingBox())!
  await drag(pane.locator('.resize'), initial.x + 190, 200)
  expect((await pane.boundingBox())!.width).toBeGreaterThan(170)
  const pen = (await tool(page, 'pen').boundingBox())!
  expect((await tool(page, 'eraser').boundingBox())!.y).toBe(pen.y)
  await drag(tool(page, 'eraser'), pen.x + 5, pen.y + 12)
  const items = await order(page)
  expect(items.indexOf('eraser')).toBe(items.indexOf('pen') - 1)
  await drag(pane.locator('.pane-bar'), 730, 145)
  await expect(pane).toHaveAttribute('data-side', 'free')
  await drag(pane.locator('.pane-bar'), 1270, 200)
  await expect(pane).toHaveAttribute('data-side', 'right')
  const docked = (await pane.boundingBox())!
  const stage = (await page.locator('.stage').boundingBox())!
  expect(docked.x).toBeCloseTo(stage.x + stage.width, 0)
  expect(docked.x + docked.width).toBeCloseTo((await page.locator('.dock.right').boundingBox())!.x, 0)
  await page.getByRole('button', { name: 'Reset panels' }).click()
  await expect(pane).toHaveAttribute('data-side', 'left')
  expect((await pane.boundingBox())!.width).toBe(initial.width)
})
