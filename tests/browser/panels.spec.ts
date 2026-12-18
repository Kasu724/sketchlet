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

async function startDragFrom(page: Page, locator: Locator, ratio = .5) {
  const source = await box(locator)
  await page.mouse.move(source.x + source.width * ratio, source.y + source.height / 2)
  await page.mouse.down()
}

async function startDrag(page: Page, name: string) {
  await startDragFrom(page, tab(page, name))
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(tab(page, 'Color')).toBeVisible()
})

test('shows the tab boundary and inserts on either side, including within a group', async ({ page }) => {
  const subTool = tab(page, 'Sub Tool')
  expect(await subTool.evaluate(tab => getComputedStyle(tab, '::before').content)).toBe('none')
  const { x, y, width, height } = await box(subTool)
  await startDrag(page, 'Color')
  await page.mouse.move(x + width * .75, y + height / 2)
  await expect(preview(page)).toHaveAttribute('data-target', 'tab')
  await expect(preview(page)).toHaveCSS('background-color', 'rgb(255, 48, 56)')
  await expect(ghost(page)).toHaveText('Color')
  await expect(ghost(page)).toHaveCSS('opacity', '0.75')
  const marker = await box(preview(page))
  expect(marker.width).toBeCloseTo(3, 4)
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
  await page.setViewportSize({ width: 1280, height: 1540 })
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

test('cancels on Escape or outside the workspace and removes the old movement menu', async ({ page }) => {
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

  await expect(workspace(page).locator('header select')).toHaveCount(0)
})

async function dragAt(page: Page, locator: Locator, x: number, y: number, ratio = .5) {
  await startDragFrom(page, locator, ratio)
  await page.mouse.move(x, y, { steps: 6 })
  await page.mouse.up()
}

async function dropPaneAtSeam(page: Page, pane: Locator, panel: Locator, edge: 'top' | 'bottom') {
  const bounds = await box(panel)
  const y = edge === 'top' ? bounds.y + 2 : bounds.y + bounds.height + 1
  await startDragFrom(page, pane.locator(':scope > .pane-bar'))
  await page.mouse.move(bounds.x + bounds.width / 2, y, { steps: 6 })
  await expect(preview(page)).toHaveAttribute('data-target', 'seam')
  await expect(preview(page)).toHaveCSS('background-color', 'rgb(255, 48, 56)')
  const marker = await box(preview(page))
  expect(marker.width).toBeCloseTo(bounds.width, 0)
  expect(marker.height).toBe(3)
  await page.mouse.up()
  await expect(preview(page)).toBeHidden()
}

test('inserts a floating pane between docked panels', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1540 })
  const groups = dockGroups(page)
  const floating = workspace(page).locator('.pane.floating')

  await tab(page, 'Tool Property').click()
  await dragAt(page, groups.nth(1).locator('header'), 660, 160, .95)
  await expect(floating.getByRole('tab', { selected: true })).toHaveText('Tool Property')
  await expect(groups).toHaveCount(2)

  await dropPaneAtSeam(page, floating, groups.first(), 'bottom')

  await expect(floating).toHaveCount(0)
  await expect(groups).toHaveCount(3)
  await expect(groups.nth(0).getByRole('tab')).toHaveText(['Color'])
  await expect(groups.nth(1).getByRole('tab')).toHaveText(['Sub Tool', 'Tool Property'])
  await expect(groups.nth(2).getByRole('tab')).toHaveText(['Brush Size'])
  await expect(groups.getByRole('tab', { selected: true })).toHaveText(['Color', 'Tool Property', 'Brush Size'])
})

test('inserts a whole docked stack above a floating panel', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1540 })
  const root = workspace(page)
  const dock = root.locator('.dock.left')
  const floating = root.locator('.pane.floating')
  const groups = floating.locator('.panel')

  await dragAt(page, dockGroups(page).first().locator('header'), 660, 160, .95)
  await expect(floating.getByRole('tab')).toHaveText(['Color'])
  await tab(page, 'Tool Property').click()
  await expect(dockGroups(page)).toHaveCount(2)

  await dropPaneAtSeam(page, dock, groups.first(), 'top')

  await expect(dock).toBeHidden()
  await expect(dockGroups(page)).toHaveCount(0)
  await expect(floating).toHaveCount(1)
  await expect(groups).toHaveCount(3)
  await expect(groups.nth(0).getByRole('tab')).toHaveText(['Sub Tool', 'Tool Property'])
  await expect(groups.nth(1).getByRole('tab')).toHaveText(['Brush Size'])
  await expect(groups.nth(2).getByRole('tab')).toHaveText(['Color'])
  await expect(floating.getByRole('tab', { selected: true })).toHaveText(['Tool Property', 'Brush Size', 'Color'])
})

test('canceling a pane drag leaves the bar usable for a drop below the last panel', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 })
  const groups = dockGroups(page)
  const floating = workspace(page).locator('.pane.floating')
  await dragAt(page, tab(page, 'Color'), 620, 150)
  const last = await box(groups.last())
  await startDragFrom(page, floating.locator('.pane-bar'))
  await page.mouse.move(last.x + last.width / 2, last.y + last.height - 2)
  await expect(preview(page)).toHaveAttribute('data-target', 'seam')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(preview(page)).toBeHidden()
  await expect(floating.getByRole('tab')).toHaveText('Color')
  await dropPaneAtSeam(page, floating, groups.last(), 'bottom')
  await expect(floating).toHaveCount(0)
  await expect(groups.getByRole('tab', { selected: true })).toHaveText(['Sub Tool', 'Brush Size', 'Color'])
})

test('blank header moves the tab group, pane grip floats and redocks a stack', async ({ page }) => {
  const root = workspace(page)
  const group = dockGroups(page).nth(1)
  await tab(page, 'Tool Property').click()
  await dragAt(page, group.locator('header'), 660, 160, .95)
  const floating = root.locator('.floating')
  await expect(floating.getByRole('tab')).toHaveText(['Sub Tool', 'Tool Property'])
  await expect(floating.getByRole('tab', { name: 'Tool Property' })).toHaveAttribute('aria-selected', 'true')
  await dragAt(page, floating.locator('.pane-bar'), 1270, 300)
  await expect(root.locator('.right [role=tab]')).toHaveText(['Sub Tool', 'Tool Property', 'Navigator', 'Layers'])
  await page.setViewportSize({ width: 800, height: 720 })
  await root.getByRole('button', { name: 'Pen', exact: true }).click()
  await expect(tab(page, 'Tool Property')).toHaveAttribute('aria-selected', 'true')
  await tab(page, 'Sub Tool').click()
  await expect(root.getByRole('button', { name: 'G-pen' })).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 720 })
  await dragAt(page, root.locator('.left .pane-bar'), 550, 100)
  await expect(floating.locator('.panel')).toHaveCount(2)
  await expect(floating.getByRole('tab')).toHaveText(['Color', 'Brush Size'])
  await dragAt(page, floating.locator('.pane-bar'), 6, 200)
  await expect(dockGroups(page)).toHaveCount(2)
  await expect(floating).toHaveCount(0)
  // Aim inside the first panel so the drop swaps docks rather than inserting at a seam.
  const target = await box(root.locator('.right .panel').first())
  await dragAt(page, root.locator('.left .pane-bar'), 1270, target.y + target.height / 2)
  await expect(root.locator('.left [role=tab]')).toHaveText(['Sub Tool', 'Tool Property', 'Navigator', 'Layers'])
  await expect(root.locator('.right [role=tab]')).toHaveText(['Color', 'Brush Size'])
  await page.setViewportSize({ width: 800, height: 720 })
  await expect(tab(page, 'Color')).toBeVisible()
  await expect(root.getByRole('button', { name: 'Add layer' })).toBeVisible()
})

for (const placement of ['docked', 'floating'] as const) {
  test(`${placement} panels stay in place when switching tabs and scrolling`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 760 })
    const root = workspace(page)
    const dock = root.locator('.dock.left')
    const pane = placement === 'docked' ? dock : root.locator('.pane.floating')
    if (placement === 'floating') {
      await dragAt(page, dock.locator('.pane-bar'), 660, 160)
      await expect(pane).toHaveCount(1)
      const edge = pane.locator(':scope > [data-edge=n]')
      const rect = await box(edge)
      const height = (await box(pane)).height
      await dragAt(page, edge, rect.x + rect.width / 2, rect.y + rect.height / 2 + height / 3)
      expect((await box(pane)).height).toBeLessThan(height)
    }

    const body = pane.locator('.pane-body')
    const panels = body.locator(':scope > .panel')
    await expect(panels).toHaveCount(3)
    const panel = panels.nth(1)
    const header = panel.locator('header')
    const content = panel.locator(':scope > :not(header, .resize, [hidden])')
    const layout = async () => Promise.all((await panels.all()).flatMap(item => [box(item), box(item.locator('header'))]))
    const select = async (name: string) => {
      const target = panel.getByRole('tab', { name, exact: true })
      await target.click()
      await expect(target).toHaveAttribute('aria-selected', 'true')
    }

    const original = await layout()
    await select('Tool Property')
    expect(await layout()).toEqual(original)
    await select('Sub Tool')
    expect(await layout()).toEqual(original)

    const separator = panel.locator('[data-edge=panel]')
    const rect = await box(separator)
    const previousHeight = (await box(panel)).height
    await dragAt(page, separator, rect.x + rect.width / 2,
      rect.y + rect.height / 2 - previousHeight + (await box(header)).height)
    expect((await box(panel)).height).toBeLessThan(previousHeight)

    const resized = await layout()
    expect(resized[0]).toEqual(original[0])
    for (const name of ['Tool Property', 'Sub Tool']) {
      await select(name)
      expect(await layout()).toEqual(resized)
      const bounds = await box(content)
      const overflow = await content.evaluate(el => el.scrollHeight - el.clientHeight)
      expect(overflow).toBeGreaterThan(0)
      await page.mouse.move(bounds.x + bounds.width * .03, bounds.y + bounds.height / 2)
      await page.mouse.wheel(0, bounds.height + overflow)
      await expect.poll(() => content.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
      expect(await body.evaluate(el => [el.scrollHeight - el.clientHeight, el.scrollTop])).toEqual([0, 0])
      expect(await layout()).toEqual(resized)
    }
    await select('Tool Property')
    expect(await content.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
    for (const item of await panels.locator('header').all()) await expect(item).toBeInViewport({ ratio: 1 })
  })
}

test('resize the dock, panel and floating edges and restore defaults', async ({ page }) => {
  const root = workspace(page)
  const dock = root.locator('.left')
  const color = dockGroups(page).first()
  const initial = await box(dock)
  const resize = async (item: Locator, edge: string, dx: number, dy: number) => {
    const handle = item.locator(':scope > [data-edge=' + edge + ']')
    const rect = await box(handle)
    await dragAt(page, handle, rect.x + rect.width / 2 + dx, rect.y + rect.height / 2 + dy)
  }
  await resize(dock, 'e', 115, 0)
  expect((await box(dock)).width).toBeCloseTo(initial.width + 115, -1)
  const previous = await box(color)
  await resize(color, 'panel', 0, -80)
  expect((await box(color)).height).toBeCloseTo(previous.height - 80, -1)
  await dragAt(page, color.locator('header'), 640, 160, .7)
  const floating = root.locator('.floating')
  const before = await box(floating)
  await resize(floating, 'se', 80, 65)
  const after = await box(floating)
  expect(after.width).toBeCloseTo(before.width + 80, -1)
  expect(after.height).toBeCloseTo(before.height + 65, -1)
  await root.getByRole('button', { name: 'Reset panels' }).click()
  expect((await box(dock)).width).toBe(initial.width)
  await expect(floating).toHaveCount(0)
})

test('the wheel shrinks before scrolling and grows back with its panel', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 960 })
  const panel = dockGroups(page).first()
  const wheel = panel.locator('.wheel')
  const content = panel.locator('.color-panel')
  const resizeTo = async (height: number) => {
    const handle = panel.locator('[data-edge=panel]')
    const current = await box(handle)
    await dragAt(page, handle, current.x + current.width / 2,
      current.y + current.height / 2 + height - (await box(panel)).height)
    const rect = await box(wheel)
    expect(rect.height).toBeCloseTo(rect.width, 0)
    return rect.width
  }
  const overflow = () => content.evaluate(el => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight])
  const initial = (await box(wheel)).width
  expect(await overflow()).toEqual([0, 0])
  const smaller = await resizeTo(280)
  expect(smaller).toBeLessThan(initial)
  expect(smaller).toBeGreaterThan(155)
  expect(await overflow()).toEqual([0, 0])
  const readout = await box(content.locator('.readout'))
  expect(readout.y + readout.height).toBeLessThanOrEqual((await box(panel)).y + (await box(panel)).height)
  expect(await resizeTo(210)).toBeCloseTo(155, 0)
  expect((await overflow())[1]).toBeGreaterThan(0)
  expect(await resizeTo(380)).toBeCloseTo(initial, 0)
  expect(await overflow()).toEqual([0, 0])

  const dock = workspace(page).locator('.dock.left')
  const edge = dock.locator(':scope > [data-edge=e]')
  const handle = await box(edge)
  await dragAt(page, edge, handle.x + handle.width / 2 + 205 - (await box(dock)).width, handle.y + handle.height / 2)
  expect((await box(dock)).width).toBeCloseTo(205, 0)
  expect(await overflow()).toEqual([0, 0])
  for (const name of ['Red', 'Green', 'Blue']) {
    await expect(content.getByRole('spinbutton', { name })).toBeInViewport({ ratio: 1 })
  }
})
