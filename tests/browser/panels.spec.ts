import { expect, test, type Locator, type Page } from '@playwright/test'

const workspace = (page: Page) => page.locator('sketchlet-canvas .workspace')
const tab = (page: Page, name: string) => workspace(page).getByRole('tab', { name, exact: true })
const dockGroups = (page: Page) => workspace(page).locator('.dock.left .panel')
const preview = (page: Page) => workspace(page).locator('.drop')
const ghost = (page: Page) => workspace(page).locator('.panel-ghost')

async function box(locator: Locator) {
  const bounds = await locator.boundingBox()
  if (!bounds) throw new Error('Expected a visible element')
  return bounds
}

async function startDrag(page: Page, name: string) {
  const source = await box(tab(page, name))
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2)
  await page.mouse.down()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(tab(page, 'Color')).toBeVisible()
})

test('shows the tab boundary and inserts on either side, including within a group', async ({ page }) => {
  const subTool = tab(page, 'Sub Tool')
  const { x, y, width, height } = await box(subTool)
  await startDrag(page, 'Color')
  await page.mouse.move(x + width * .75, y + height / 2)
  await expect(preview(page)).toHaveAttribute('data-target', 'tab')
  await expect(preview(page)).toHaveCSS('background-color', 'rgb(255, 48, 56)')
  await expect(ghost(page)).toHaveText('Color')
  await expect(ghost(page)).toHaveCSS('opacity', '0.75')
  const marker = await box(preview(page))
  expect(marker.width).toBe(3)
  expect(marker.height).toBe(height)
  expect(marker.x + marker.width / 2).toBeCloseTo(x + width, 0)
  await page.mouse.up()
  const tabs = dockGroups(page).first().getByRole('tab')
  await expect(tabs).toHaveText(['Sub Tool', 'Color', 'Tool Property'])
  await expect(tab(page, 'Color')).toHaveAttribute('aria-selected', 'true')

  const first = await box(subTool)
  await startDrag(page, 'Color')
  await page.mouse.move(first.x + 10, first.y + first.height / 2)
  await expect(preview(page)).toHaveAttribute('data-target', 'tab')
  expect((await box(preview(page))).x).toBeCloseTo(first.x, 0)
  await page.mouse.up()
  await expect(tabs).toHaveText(['Color', 'Sub Tool', 'Tool Property'])
  await expect(ghost(page)).toBeHidden()
})

test('highlights only the panel body and inserts as its first tab', async ({ page }) => {
  const destination = dockGroups(page).nth(1)
  const body = await box(destination.locator('.presets'))
  await startDrag(page, 'Color')
  await page.mouse.move(body.x + body.width / 2, body.y + body.height / 2)
  await expect(preview(page)).toHaveAttribute('data-target', 'body')
  await expect(preview(page)).toHaveCSS('background-color', 'rgba(255, 48, 56, 0.3)')
  expect(await box(preview(page))).toEqual(body)
  await page.mouse.up()

  const group = dockGroups(page).first()
  await expect(group.getByRole('tab')).toHaveText(['Color', 'Sub Tool', 'Tool Property'])
  await expect(group.locator('.color-panel')).toBeVisible()
  await expect(group.locator('.presets')).toBeHidden()
  await tab(page, 'Color').press('ArrowRight')
  await expect(group.locator('.presets')).toBeVisible()
  await expect(tab(page, 'Sub Tool')).toBeFocused()
})

test('shows narrow dock seams and inserts above, between, and below panels', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1200 })
  const groups = dockGroups(page)
  const labels = groups.locator('[aria-selected=true]')
  const first = await box(groups.first())
  const x = first.x + first.width / 2
  const seam = async (name: string, y: number, edge: number) => {
    await startDrag(page, name)
    await page.mouse.move(x, y)
    await expect(preview(page)).toHaveAttribute('data-target', 'seam')
    const marker = await box(preview(page))
    expect(marker.width).toBe(first.width)
    expect(marker.height).toBe(3)
    expect(marker.y).toBeCloseTo(Math.max(first.y, edge - marker.height / 2), 0)
    await page.mouse.up()
  }

  await seam('Brush Size', first.y + first.height + 1, first.y + first.height)
  await expect(labels).toHaveText(['Color', 'Brush Size', 'Sub Tool'])
  await seam('Sub Tool', first.y + 3, first.y)
  await expect(labels).toHaveText(['Sub Tool', 'Color', 'Brush Size', 'Tool Property'])
  const last = await box(groups.last())
  await seam('Color', last.y + last.height + 2, last.y + last.height)
  await expect(labels).toHaveText(['Sub Tool', 'Brush Size', 'Tool Property', 'Color'])
})

test('cancels on Escape or outside the workspace and keeps menu grouping available', async ({ page }) => {
  const subTool = await box(tab(page, 'Sub Tool'))
  await startDrag(page, 'Color')
  await page.mouse.move(subTool.x + subTool.width * .75, subTool.y + subTool.height / 2)
  await expect(preview(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(preview(page)).toBeHidden()
  await expect(ghost(page)).toBeHidden()
  await page.mouse.up()
  const groups = dockGroups(page)
  await expect(groups).toHaveCount(3)
  await expect(groups.first().getByRole('tab')).toHaveText('Color')

  const bounds = await box(workspace(page))
  await startDrag(page, 'Color')
  await page.mouse.move(subTool.x + subTool.width * .75, subTool.y + subTool.height / 2)
  await expect(preview(page)).toBeVisible()
  await page.mouse.move(bounds.x + 10, bounds.y - 10)
  await expect(preview(page)).toBeHidden()
  await page.mouse.up()
  await expect(groups).toHaveCount(3)
  await expect(groups.first().getByRole('tab')).toHaveText('Color')

  const menu = groups.first().getByRole('combobox', { name: 'Move panel' })
  await menu.focus()
  await menu.selectOption({ label: 'Tab with Sub Tool' })
  await expect(groups.first().getByRole('tab')).toHaveText(['Sub Tool', 'Tool Property', 'Color'])
})
