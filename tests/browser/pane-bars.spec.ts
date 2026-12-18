import { expect, test, type Locator, type Page } from '@playwright/test'

const workspace = (page: Page) => page.locator('sketchlet-canvas .workspace')
const bar = (pane: Locator) => pane.locator(':scope > .pane-bar')
const collapse = (pane: Locator) => bar(pane).locator('button.pane-collapse')
const grip = (pane: Locator) => bar(pane).getByRole('separator')

async function box(locator: Locator) {
  const bounds = await locator.boundingBox()
  if (!bounds) throw new Error('Expected a visible element')
  return bounds
}

async function startDrag(page: Page, handle: Locator) {
  const bounds = await box(handle)
  const x = bounds.x + bounds.width / 2
  const y = bounds.y + bounds.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  return { x, y }
}

async function resizeByGrip(page: Page, pane: Locator, dx: number) {
  const before = await box(pane)
  const source = await startDrag(page, grip(pane))
  await page.mouse.move(source.x + dx, source.y, { steps: 6 })
  await expect(workspace(page).locator('.panel-ghost')).toBeHidden()
  await page.mouse.up()
  const width = (await box(pane)).width
  expect(width).toBeCloseTo(before.width + Math.abs(dx), 0)
  return width
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(workspace(page).getByRole('tab', { name: 'Color', exact: true })).toBeVisible()
})

test('dock and tools grips resize in place and their collapse controls operate independently', async ({ page }) => {
  const root = workspace(page)
  const dock = root.locator('.dock.left')
  const tools = root.locator('.tools-pane')
  const color = dock.getByRole('tab', { name: 'Color', exact: true })
  const pen = tools.getByRole('button', { name: 'Pen', exact: true })
  const initialDockWidth = (await box(dock)).width
  const initialToolsWidth = (await box(tools)).width

  const dockWidth = await resizeByGrip(page, dock, 75)
  await expect(color).toBeVisible()
  await expect(root.locator('.floating')).toHaveCount(0)
  const toolsWidth = await resizeByGrip(page, tools, 100)
  await expect(tools).toHaveAttribute('data-side', 'left')
  await expect(pen).toBeVisible()

  await collapse(dock).press('Enter')
  await expect(collapse(dock)).toHaveAttribute('aria-expanded', 'false')
  await expect(color).toBeHidden()
  await expect(collapse(tools)).toHaveAttribute('aria-expanded', 'true')
  await expect(pen).toBeVisible()

  await collapse(tools).click()
  await expect(collapse(tools)).toHaveAttribute('aria-expanded', 'false')
  await expect(pen).toBeHidden()
  await collapse(dock).click()
  await expect(collapse(dock)).toHaveAttribute('aria-expanded', 'true')
  await expect(color).toBeVisible()
  await expect(pen).toBeHidden()
  expect((await box(dock)).width).toBe(dockWidth)

  await collapse(tools).press('Space')
  await expect(collapse(tools)).toHaveAttribute('aria-expanded', 'true')
  await expect(pen).toBeVisible()
  expect((await box(tools)).width).toBe(toolsWidth)

  await collapse(dock).click()
  await collapse(tools).click()
  await root.getByRole('button', { name: 'Reset panels' }).click()
  await expect(collapse(dock)).toHaveAttribute('aria-expanded', 'true')
  await expect(collapse(tools)).toHaveAttribute('aria-expanded', 'true')
  await expect(color).toBeVisible()
  await expect(pen).toBeVisible()
  expect((await box(dock)).width).toBe(initialDockWidth)
  expect((await box(tools)).width).toBe(initialToolsWidth)
})

test('floating and right dock headers keep their move, resize and collapse controls separate', async ({ page }) => {
  const root = workspace(page)
  const left = root.locator('.dock.left')
  const right = root.locator('.dock.right')
  const floating = root.locator('.pane.floating')
  const subTool = left.getByRole('tab', { name: 'Sub Tool', exact: true })
  const area = await box(root)

  await startDrag(page, left.getByRole('tab', { name: 'Color', exact: true }))
  await page.mouse.move(area.x + area.width / 2, area.y + 120, { steps: 6 })
  await page.mouse.up()
  const floatingColor = floating.getByRole('tab', { name: 'Color', exact: true })
  await expect(floatingColor).toBeVisible()
  const floatingWidth = await resizeByGrip(page, floating, 60)

  await collapse(floating).click()
  await expect(collapse(floating)).toHaveAttribute('aria-expanded', 'false')
  await expect(floatingColor).toBeHidden()
  await expect(subTool).toBeVisible()
  await collapse(floating).click()
  await expect(floatingColor).toBeVisible()
  expect((await box(floating)).width).toBe(floatingWidth)

  await startDrag(page, bar(floating))
  await page.mouse.move(area.x + area.width - 10, area.y + 150, { steps: 6 })
  await page.mouse.up()
  const dockedColor = right.getByRole('tab', { name: 'Color', exact: true })
  await expect(dockedColor).toBeVisible()
  await expect(floating).toHaveCount(0)
  const rightWidth = await resizeByGrip(page, right, -45)

  await collapse(right).click()
  await expect(collapse(right)).toHaveAttribute('aria-expanded', 'false')
  await expect(dockedColor).toBeHidden()
  await expect(subTool).toBeVisible()
  await collapse(right).click()
  await expect(collapse(right)).toHaveAttribute('aria-expanded', 'true')
  await expect(dockedColor).toBeVisible()
  expect((await box(right)).width).toBe(rightWidth)
})

test('tools pane supports arrow keys, canceled grip drags and every floating edge', async ({ page }) => {
  const tools = workspace(page).locator('.tools-pane')
  const initial = await box(tools)
  await grip(tools).press('Shift+ArrowRight')
  expect((await box(tools)).width).toBe(initial.width + 32)
  const source = await startDrag(page, grip(tools))
  await page.mouse.move(source.x + 56, source.y, { steps: 3 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect((await box(tools)).width).toBe(initial.width + 32)

  await startDrag(page, bar(tools))
  await page.mouse.move(680, 130, { steps: 8 })
  await page.mouse.up()
  await expect(tools).toHaveAttribute('data-side', 'free')
  await resizeByGrip(page, tools, 60)
  for (const edge of ['w', 'e', 'n', 's']) {
    const before = await box(tools)
    const handle = await startDrag(page, tools.locator('[data-edge=' + edge + ']'))
    const dx = edge === 'w' ? -20 : edge === 'e' ? 20 : 0
    const dy = edge === 'n' ? -20 : edge === 's' ? 20 : 0
    await page.mouse.move(handle.x + dx, handle.y + dy, { steps: 3 })
    await page.mouse.up()
    const after = await box(tools)
    expect(after.width).toBeCloseTo(before.width + Math.abs(dx), 0)
    expect(after.height).toBeCloseTo(before.height + Math.abs(dy), 0)
  }
})

test('narrow tools strip can collapse and resize independently of the lower docks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 })
  const root = workspace(page)
  const tools = root.locator('.tools-pane')
  await resizeByGrip(page, tools, 42)
  await collapse(tools).click()
  await expect(tools.locator('.rail')).toBeHidden()
  await collapse(tools).click()
  await root.getByRole('tab', { name: 'Sub Tool', exact: true }).click()
  await expect(root.getByRole('button', { name: 'G-pen' })).toBeVisible()
  const dock = root.locator('.left')
  expect((await box(dock)).x).toBe((await box(tools)).width)
  const before = (await box(dock)).width
  await grip(dock).press('ArrowLeft')
  expect((await box(dock)).width).toBeCloseTo(before - 8, 0)
  const right = root.locator('.right')
  const rightWidth = (await box(right)).width
  await collapse(dock).click()
  await expect(dock.locator('.pane-body')).toBeHidden()
  expect((await box(dock)).width).toBe(24)
  expect((await box(right)).width).toBeGreaterThan(rightWidth)
  await collapse(dock).click()
  await expect(dock.locator('.pane-body')).toBeVisible()
  expect((await box(dock)).width).toBeCloseTo(before - 8, 0)
  await collapse(right).click()
  expect((await box(right)).width).toBe(24)
  expect((await box(dock)).width).toBeGreaterThan(before)
})

// Inspect the rasterized marks, since equal CSS widths can round differently.
for (const scale of [1.25, 1.5]) {
  test.describe('pane grips at ' + scale + 'x', () => {
    test.use({ deviceScaleFactor: scale })
    test('three equal strokes with equal gaps on both panes', async ({ page }) => {
      const root = workspace(page)
      for (const pane of [root.locator('.dock.left'), root.locator('.tools-pane')]) {
        const image = await grip(pane).screenshot()
        const marks = await page.evaluate(async png => {
          const icon = new Image()
          icon.src = 'data:image/png;base64,' + png
          await icon.decode()
          const ctx = document.createElement('canvas').getContext('2d')!
          ctx.drawImage(icon, 0, 0)
          const row = ctx.getImageData(0, Math.floor(icon.height / 2), icon.width, 1).data
          const pixels = Array.from(row).filter((_, i) => i % 4 === 0)
          return pixels.map(red => red > 100 ? '#' : ' ').join('').trim()
        }, image.toString('base64'))
        expect(marks).toMatch(/^(#+)( +)\1\2\1$/)
      }
    })
  })
}
