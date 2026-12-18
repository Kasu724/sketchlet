import { expect, test, type Locator, type Page } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import type { SketchletCanvas } from 'sketchlet'

const host = (page: Page) => page.locator('sketchlet-canvas')
const editor = (page: Page) => host(page).getByRole('dialog', { name: 'Sub Tool Detail' })
const prop = (page: Page) => host(page).locator('.brush-quick')
const control = (page: Page, name: string) => editor(page).getByRole('button', { name, exact: true })
type Dynamics = 'Brush Size' | 'Opacity'
const trigger = (panel: Locator, channel: Dynamics) => panel.getByRole('button', { name: `${channel} Dynamics`, exact: true })
const dynamics = (page: Page, channel: Dynamics) => host(page).getByRole('dialog', { name: `${channel} Dynamics`, exact: true })
const toggle = (panel: Locator, name: string) => panel.getByRole('checkbox', { name, exact: true })
const range = (panel: Locator, name: string) => panel.getByRole('slider', { name, exact: true })
const curve = (panel: Locator, name: string) => panel.getByRole('group', { name, exact: true })
const inertCurve = (panel: Locator, name: string) => panel.locator(`[inert] [role="group"][aria-label="${name}"]`)
const point = (panel: Locator, name: string, input: string) => range(curve(panel, name), 'Output at ' + input)
const category = (page: Page, name: string) => editor(page).locator('nav').getByRole('button', { name, exact: true }).click()
const snapshot = (page: Page) => host(page).evaluate((el: SketchletCanvas) => el.getDocument())
const open = (page: Page) => host(page).getByRole('button', { name: 'Brush editor', exact: true }).click()
const close = (page: Page) => control(page, 'Close brush editor').click()
const set = (page: Page, name: string, value: number) =>
  editor(page).getByRole('slider', { name, exact: true }).fill(String(value))
const shape = (group: Locator, name: string) => group.getByRole('button', { name, exact: true })

async function center(locator: Locator) {
  const { x, y, width, height } = (await locator.boundingBox())!
  return { x: x + width / 2, y: y + height / 2 }
}

async function dragPoint(page: Page, handle: Locator, x: number, y: number) {
  const start = await center(handle)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 4 })
  await page.mouse.up()
}

async function line(page: Page) {
  const rect = (await host(page).locator('canvas').boundingBox())!
  await page.mouse.move(rect.x + rect.width * .2, rect.y + rect.height * .44)
  await page.mouse.down()
  await page.mouse.move(rect.x + rect.width * .8, rect.y + rect.height * .55, { steps: 20 })
  await page.mouse.up()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(host(page).locator('canvas')).toBeVisible()
})

test('brush controls are compact and the two shape groups indent only their child categories', async ({ page }) => {
  await host(page).getByRole('tab', { name: 'Tool Property' }).click()
  await prop(page).getByRole('button', { name: 'Sub Tool Detail' }).click()
  await category(page, 'Ink')
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
  for (const pane of [prop(page), editor(page)]) {
    const row = pane.locator('.brush-line').filter({ has: page.getByRole('slider', { name: 'Opacity', exact: true }) })
    await expect(row).toHaveCSS('border-bottom-width', '0px')
    expect((await row.boundingBox())!.height).toBeLessThanOrEqual(coarse ? 30 : 26)
  }

  const indented = await editor(page).locator('nav button').evaluateAll(buttons => {
    const inset = (button: Element) => parseFloat(getComputedStyle(button).paddingInlineStart)
    return buttons.filter(b => inset(b) > inset(buttons[0])).map(b => b.textContent)
  })
  expect(indented).toEqual([
    'Brush tip', 'Spraying effect', 'Stroke', 'Texture',
    '2 - Brush tip', '2 - Spraying effect', '2 - Stroke', '2 - Texture',
  ])
})

test('live test strokes, pressure points, property eyes and saved defaults belong to the selected preset', async ({ page }) => {
  await open(page)
  const win = editor(page)
  const band = win.getByAltText('Brush preview')
  await expect(band).toHaveAttribute('src', /^data:image/)
  const before = await band.getAttribute('src')
  await band.click()
  await expect(band).not.toHaveAttribute('src', before!)
  await control(page, 'Reset preview').click()
  await expect(band).toHaveAttribute('src', before!)
  const sizeButton = trigger(win, 'Brush Size')
  const size = dynamics(page, 'Brush Size')
  await sizeButton.click()
  await shape(curve(size, 'Size pressure curve'), 'Soft').click()
  const middle = point(size, 'Size pressure curve', '50% pressure')
  await middle.press('ArrowUp')
  await expect(middle).toHaveAttribute('aria-valuenow', '76')
  await expect(band).not.toHaveAttribute('src', before!)
  await page.keyboard.press('Escape')
  await expect(size).toBeHidden()
  await expect(win).toBeVisible()
  await expect(sizeButton).toBeFocused()
  await set(page, 'Brush size', 84)
  await category(page, 'Correction')
  await control(page, 'Show Adjust by speed in Tool Property').click()
  await win.getByRole('checkbox', { name: 'Adjust by speed' }).check()
  await control(page, 'Save as default').click()
  await win.getByRole('checkbox', { name: 'Adjust by speed' }).uncheck()
  await control(page, 'Reset to default').click()
  await expect(win.getByRole('checkbox', { name: 'Adjust by speed' })).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(win).toBeHidden()
  expect((await snapshot(page)).operations).toHaveLength(0)
  await host(page).getByRole('tab', { name: 'Tool Property' }).click()
  await expect(prop(page).getByRole('checkbox', { name: 'Adjust by speed' })).toBeChecked()
  await prop(page).getByRole('button', { name: 'Sub Tool Detail' }).click()
  await category(page, 'Brush Size')
  await sizeButton.click()
  await expect(middle).toHaveAttribute('aria-valuenow', '76')
  await page.keyboard.press('Escape')
  await close(page)
  await line(page)
  expect((await snapshot(page)).operations[0]).toMatchObject({
    size: 84, brush: { detail: { pressureCurve: [0, 0, 50, 76, 100, 100], adjustSpeed: true } },
  })
  await host(page).getByRole('button', { name: 'Eraser', exact: true }).click()
  await host(page).getByRole('tab', { name: 'Tool Property' }).click()
  await expect(prop(page).getByRole('checkbox', { name: 'Adjust by speed' })).toHaveCount(0)
})

test('size dynamics share minimums and curves across Tool Property, Brush Size and Sub Tool Detail', async ({ page }) => {
  await host(page).getByRole('tab', { name: 'Tool Property' }).click()
  const quick = trigger(prop(page), 'Brush Size')
  const sizeGrid = trigger(host(page).locator('.size-panel'), 'Brush Size')
  const size = dynamics(page, 'Brush Size')
  await quick.click()
  const pressure = toggle(size, 'Pen pressure')
  const minimum = range(size, 'Pen pressure minimum')
  const pressurePoint = point(size, 'Size pressure curve', '50% pressure')
  await expect(pressure).toBeChecked()
  await expect(minimum).toHaveValue('0')
  await minimum.fill('20')
  await shape(curve(size, 'Size pressure curve'), 'Soft').click()
  await pressurePoint.press('Shift+ArrowDown')
  await pressure.uncheck()
  await expect(minimum).toBeDisabled()
  await expect(inertCurve(size, 'Size pressure curve')).toHaveCount(1)
  await quick.click()
  await expect(size).toBeHidden()

  await sizeGrid.click()
  await expect(pressure).not.toBeChecked()
  await pressure.check()
  await expect(minimum).toHaveValue('20')
  await expect(pressurePoint).toHaveAttribute('aria-valuenow', '65')
  await toggle(size, 'Tilt').check()
  await range(size, 'Tilt minimum').fill('85')
  await range(size, 'Tilt maximum').fill('150')
  await point(size, 'Size tilt curve', 'horizontal tilt (90°)').press('End')
  await page.keyboard.press('Escape')

  await prop(page).getByRole('button', { name: 'Sub Tool Detail' }).click()
  const editorSize = trigger(editor(page), 'Brush Size')
  await editorSize.click()
  await expect(range(size, 'Tilt minimum')).toHaveValue('85')
  await expect(range(size, 'Tilt maximum')).toHaveValue('150')
  await expect(point(size, 'Size tilt curve', 'horizontal tilt (90°)')).toHaveAttribute('aria-valuenow', '100')
  await toggle(size, 'Velocity').check()
  await range(size, 'Velocity minimum').fill('64')
  await toggle(size, 'Random').check()
  await range(size, 'Random minimum').fill('78')
  await page.keyboard.press('Escape')
  await close(page)
  await line(page)
  expect((await snapshot(page)).operations[0]).toMatchObject({ brush: { pressure: true, detail: {
    minSize: 20,
    pressureCurve: [0, 0, 50, 65, 100, 100],
    sizeTilt: 15,
    sizeTiltMax: 150,
    sizeTiltCurve: [0, 100, 100, 100],
    sizeSpeed: 36,
    sizeRandom: 22,
  } } })
})

test('clicking the response line and the graph adds points that can be dragged and removed', async ({ page }) => {
  await open(page)
  await trigger(editor(page), 'Brush Size').click()
  const size = dynamics(page, 'Brush Size')
  const group = curve(size, 'Size pressure curve')
  const handles = group.locator('.curve-point')
  const line = group.locator('path.curve-line')
  const { x, y, width, height } = (await group.locator('.curve-plot').boundingBox())!
  const graphX = (input: number) => x + width * input / 100
  const graphY = (output: number) => y + height * (100 - output) / 100
  const input = async (index: number) => ((await center(handles.nth(index))).x - x) / width * 100
  const output = async (index: number) => Number(await handles.nth(index).getAttribute('aria-valuenow'))

  await expect(handles).toHaveCount(2)
  const onLine = await line.evaluate((path: SVGPathElement) => {
    const point = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM()!)
    return { x: point.x, y: point.y }
  })
  await page.mouse.click(onLine.x, onLine.y)
  await expect(handles).toHaveCount(3)
  expect(Math.abs(await input(1) - 50)).toBeLessThanOrEqual(1)
  expect(Math.abs(await output(1) - 50)).toBeLessThanOrEqual(1)

  await dragPoint(page, handles.nth(1), graphX(40), graphY(20))
  expect(Math.abs(await input(1) - 40)).toBeLessThanOrEqual(1)
  expect(Math.abs(await output(1) - 20)).toBeLessThanOrEqual(1)
  await expect(line).toHaveAttribute('d', /[Qq]/)

  await page.mouse.click(graphX(75), graphY(45))
  await expect(handles).toHaveCount(4)
  const neighbor = await input(2)
  expect(Math.abs(neighbor - 75)).toBeLessThanOrEqual(1)
  await dragPoint(page, handles.nth(1), graphX(95), graphY(72))
  expect(await input(1)).toBeLessThan(neighbor)
  expect(neighbor - await input(1)).toBeLessThanOrEqual(1)
  expect(await input(2)).toBe(neighbor)
  expect(Math.abs(await output(1) - 72)).toBeLessThanOrEqual(1)

  await dragPoint(page, handles.nth(1), graphX(65), y + height + 30)
  await expect(handles).toHaveCount(3)
  expect(await input(1)).toBe(neighbor)
  expect(Math.abs(await output(1) - 45)).toBeLessThanOrEqual(1)

  const start = point(size, 'Size pressure curve', '0% pressure')
  await dragPoint(page, start, graphX(20), graphY(70))
  expect(Math.abs(await input(0))).toBeLessThanOrEqual(1)
  expect(Math.abs(await output(0) - 70)).toBeLessThanOrEqual(1)
  await dragPoint(page, start, graphX(25), y + height + 30)
  await expect(handles).toHaveCount(3)
  await expect(start).toBeVisible()
})

test('response presets set handle count and accept directional edits and removal from the keyboard', async ({ page }) => {
  await open(page)
  await trigger(editor(page), 'Brush Size').click()
  const size = dynamics(page, 'Brush Size')
  const group = curve(size, 'Size pressure curve')
  const handles = group.getByRole('slider')
  const at = (input: number) => point(size, 'Size pressure curve', `${input}% pressure`)

  await shape(group, 'Soft').click()
  await expect(handles).toHaveCount(3)
  await expect(at(50)).toHaveAttribute('aria-valuenow', '75')
  await shape(group, 'Firm').click()
  await expect(handles).toHaveCount(3)
  await expect(at(50)).toHaveAttribute('aria-valuenow', '25')
  await at(50).press('ArrowRight')
  await expect(at(51)).toBeFocused()
  await expect(at(51)).toHaveAttribute('aria-valuenow', '25')
  await at(51).press('Shift+ArrowLeft')
  await at(41).press('Shift+ArrowUp')
  await at(41).press('ArrowDown')
  await expect(at(41)).toHaveAttribute('aria-valuenow', '34')
  await at(41).press('Delete')
  await expect(handles).toHaveCount(2)
  await at(0).press('Insert')
  await expect(at(50)).toBeFocused()
  await expect(at(50)).toHaveAttribute('aria-valuenow', '50')
  await at(50).press('Backspace')
  await expect(handles).toHaveCount(2)
  await at(0).press('ArrowRight')
  await at(0).press('Delete')
  await at(100).press('ArrowLeft')
  await at(100).press('Backspace')
  await expect(at(0)).toHaveAttribute('aria-valuenow', '0')
  await expect(at(100)).toHaveAttribute('aria-valuenow', '100')

  await shape(group, 'Firm').click()
  await shape(group, 'Linear').click()
  await expect(handles).toHaveCount(2)
  await expect(at(0)).toHaveAttribute('aria-valuenow', '0')
  await expect(at(100)).toHaveAttribute('aria-valuenow', '100')
})

test('dragging a tilt point and typing a limit update the brush before an outside click', async ({ page }) => {
  await open(page)
  const size = dynamics(page, 'Brush Size')
  await trigger(editor(page), 'Brush Size').click()
  await toggle(size, 'Tilt').check()
  const group = curve(size, 'Size tilt curve')
  const plot = (await group.locator('.curve-plot').boundingBox())!
  const horizontal = point(size, 'Size tilt curve', 'horizontal tilt (90°)')
  const upright = point(size, 'Size tilt curve', 'upright tilt (0°)')
  expect((await center(horizontal)).x).toBeLessThan((await center(upright)).x)
  await shape(group, 'Soft').click()
  const middle = point(size, 'Size tilt curve', '45° tilt')
  await expect(middle).toHaveAttribute('aria-valuenow', '75')
  await dragPoint(page, middle, plot.x + plot.width * .25, plot.y + plot.height * .2)
  const handle = group.getByRole('slider', { name: /Output at [\d.]+° tilt/ })
  expect(Math.abs(Number(await handle.getAttribute('aria-valuenow')) - 80)).toBeLessThanOrEqual(1)
  await size.getByRole('spinbutton', { name: 'Tilt minimum value' }).fill('31')
  await category(page, 'Ink')
  await expect(size).toBeHidden()
  await category(page, 'Brush Size')
  await trigger(editor(page), 'Brush Size').click()
  await expect(range(size, 'Tilt minimum')).toHaveValue('31')
  await size.getByRole('button', { name: 'Close dynamics' }).click()
  await expect(size).toBeHidden()
  await expect(editor(page)).toBeVisible()
  await close(page)
  await line(page)
  const stroke = (await snapshot(page)).operations[0]
  if (stroke.type !== 'stroke') throw Error('missing stroke')
  const [firstX, firstY, middleX, middleY, lastX, lastY] = stroke.brush!.detail!.sizeTiltCurve!
  expect([firstX, firstY, lastX, lastY]).toEqual([0, 100, 100, 0])
  expect(Math.abs(middleX - 75)).toBeLessThanOrEqual(1)
  expect(Math.abs(middleY - 80)).toBeLessThanOrEqual(1)
})

test('opacity dynamics remember disabled settings and apply only to subsequent strokes', async ({ page }) => {
  await host(page).getByRole('tab', { name: 'Tool Property' }).click()
  const opacity = dynamics(page, 'Opacity')
  await trigger(prop(page), 'Opacity').click()
  const pressure = toggle(opacity, 'Pen pressure')
  const minimum = range(opacity, 'Pen pressure minimum')
  const pressurePoint = point(opacity, 'Opacity pressure curve', '50% pressure')
  await expect(pressure).not.toBeChecked()
  await expect(minimum).toBeDisabled()
  await expect(inertCurve(opacity, 'Opacity pressure curve')).toHaveCount(1)
  await pressure.check()
  await minimum.fill('33')
  await shape(curve(opacity, 'Opacity pressure curve'), 'Firm').click()
  await pressurePoint.press('ArrowUp')
  await pressure.uncheck()
  await expect(inertCurve(opacity, 'Opacity pressure curve')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await line(page)
  const first = (await snapshot(page)).operations[0]
  expect(first).not.toHaveProperty('brush.detail.opacityPressure')

  await prop(page).getByRole('button', { name: 'Sub Tool Detail' }).click()
  await category(page, 'Ink')
  await trigger(editor(page), 'Opacity').click()
  await expect(pressure).not.toBeChecked()
  await pressure.check()
  await expect(minimum).toHaveValue('33')
  await expect(pressurePoint).toHaveAttribute('aria-valuetext', '26% output')
  await toggle(opacity, 'Tilt').check()
  await range(opacity, 'Tilt minimum').fill('65')
  await range(opacity, 'Tilt maximum').fill('135')
  await point(opacity, 'Opacity tilt curve', 'upright tilt (0°)').press('Shift+ArrowDown')
  await page.keyboard.press('Escape')
  await close(page)
  await line(page)
  const strokes = (await snapshot(page)).operations
  expect(strokes[0]).toEqual(first)
  expect(strokes[1]).toMatchObject({ brush: { detail: {
    opacityPressure: 67,
    opacityPressureCurve: [0, 0, 50, 26, 100, 100],
    opacityTilt: 35,
    opacityTiltMax: 135,
    opacityTiltCurve: [0, 90, 100, 0],
  } } })
})

test('density and thickness curves enable their own dynamics and persist on new strokes', async ({ page }) => {
  await open(page)
  const win = editor(page)
  const expand = (name: string) => win.locator('summary').getByText(name, { exact: true }).click()

  await category(page, 'Brush tip')
  await set(page, 'Density by velocity', 42)
  await expand('Thickness pressure curve')
  await shape(curve(win, 'Thickness pressure curve'), 'Firm').click()
  await point(win, 'Thickness pressure curve', '50% pressure').press('Home')
  await expand('Density pressure curve')
  await shape(curve(win, 'Density pressure curve'), 'Firm').click()
  await point(win, 'Density pressure curve', '50% pressure').press('End')
  await expand('Density tilt curve')
  const upright = point(win, 'Density tilt curve', 'upright tilt (0°)')
  const horizontal = point(win, 'Density tilt curve', 'horizontal tilt (90°)')
  await upright.scrollIntoViewIfNeeded()
  expect((await center(upright)).x).toBeLessThan((await center(horizontal)).x)
  await horizontal.press('Shift+ArrowUp')
  await expect(win.getByRole('slider', { name: 'Thickness by pressure', exact: true })).toHaveValue('100')
  await expect(win.getByRole('slider', { name: 'Density by tilt', exact: true })).toHaveValue('100')

  await close(page)
  await line(page)
  expect((await snapshot(page)).operations[0]).toMatchObject({ brush: { detail: {
    densityPressure: 100,
    densityPressureCurve: [0, 0, 50, 100, 100, 100],
    densityTilt: 100,
    densityTiltCurve: [0, 100, 100, 10],
    densitySpeed: 42,
    thicknessPressure: 100,
    thicknessPressureCurve: [0, 0, 50, 0, 100, 100],
  } } })
})

test('spray, texture, dual tips, jitter, motion, taper and watercolor replay identically after a document round trip', async ({ page }) => {
  await open(page)
  await set(page, 'Brush size', 80)
  await trigger(editor(page), 'Brush Size').click()
  const size = dynamics(page, 'Brush Size')
  await toggle(size, 'Tilt').check()
  await range(size, 'Tilt minimum').fill('85')
  await page.keyboard.press('Escape')
  await category(page, 'Ink')
  await set(page, 'Opacity', 77)
  await category(page, 'Brush shape')
  await editor(page).getByLabel('Tip shape', { exact: true }).selectOption('diamond')
  await category(page, 'Color Jitter')
  await set(page, 'Hue', 70)
  await category(page, 'Spraying effect')
  await editor(page).getByRole('checkbox', { name: 'Spraying effect' }).check()
  await set(page, 'Particle density', 4)
  await category(page, 'Texture')
  await editor(page).getByRole('combobox', { name: 'Texture', exact: true }).selectOption('paper')
  await category(page, '2 - Brush shape')
  await editor(page).getByRole('checkbox', { name: 'Dual brush' }).check()
  await category(page, 'Watercolor edge')
  await set(page, 'Watercolor edge', 3)
  await category(page, 'Starting and ending')
  await set(page, 'Ending', 30)
  await close(page)
  await line(page)
  const doc = await snapshot(page)
  expect(doc.version).toBe(5)
  expect(doc.operations[0]).toMatchObject({ brush: { seed: expect.any(Number), opacity: 77,
    detail: { texture: 'paper', shape: 'diamond', dual: true, edge: 3, hue: 70, spray: true, particles: 4, taperEnd: 30 } } })
  const stroke = doc.operations[0]
  if (stroke.type !== 'stroke') throw Error('missing stroke')
  expect(stroke.motion?.length).toBe(stroke.samples.length * 3)
  const result = await host(page).evaluate(async (el: SketchletCanvas) => {
    const doc = el.getDocument()
    const canvas = el.shadowRoot!.querySelector('canvas')!
    const snapshot = () => canvas.toDataURL()
    const exported = async () => new Uint8Array(await (await el.exportPng()).arrayBuffer())
    const first = snapshot()
    const image = await exported()
    const alpha = canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data
    const ink = alpha.some((value, i) => i%4 === 3 && value > 0)
    el.undo()
    const empty = el.getDocument().version
    const redrawn = el.redo() && first === snapshot()
    el.loadDocument(JSON.parse(JSON.stringify(doc)))
    const replay = await exported()
    return [ink, empty, redrawn, first === snapshot(), image.length === replay.length && image.every((byte,i) => byte === replay[i])]
  })
  expect(result).toEqual([true,1,true,true,true])
})

test('imports CSP settings into editable controls and records them on the next stroke', async ({ page }, info) => {
  const path = info.outputPath('effects.sut')
  const db = new DatabaseSync(path)
  db.exec(`CREATE TABLE Node (NodeName TEXT, NodeVariantID INTEGER);
    INSERT INTO Node VALUES ('Grain pen',1);
    CREATE TABLE Variant (VariantID INTEGER PRIMARY KEY, BrushSize REAL, Stickness REAL, BrushUseSpray INTEGER,
      BrushSprayDensity REAL, BrushSpraySize REAL, BrushUseWaterEdge INTEGER, BrushWaterEdgeRadius REAL, BrushFlow REAL);
    INSERT INTO Variant VALUES (1, 75, 47, 1, 8, 12, 1, 4, 67);`)
  db.close()
  await host(page).locator('.imports input').setInputFiles({ name:'Grain.sut', mimeType:'application/octet-stream', buffer: readFileSync(path) })
  await expect(host(page).getByRole('button', { name:'Grain pen' })).toHaveAttribute('aria-pressed','true')
  await open(page)
  await category(page, 'Correction')
  await expect(editor(page).getByRole('slider', { name:'Stabilization',exact:true })).toHaveValue('47')
  await category(page, 'Spraying effect')
  await expect(editor(page).getByRole('checkbox', { name:'Spraying effect' })).toBeChecked()
  await expect(editor(page).getByRole('slider', { name:'Particle density' })).toHaveValue('8')
  await set(page, 'Particle density', 5)
  await close(page)
  await line(page)
  expect((await snapshot(page)).operations[0]).toMatchObject({ size:75, brush:{ flow:67, detail:{ particles:5, edge:4, spray:true } } })
})

test('PNG tips can be added, ordered, reused as texture and reset independently of history', async ({ page }) => {
  const png = await page.evaluate(() => {
    const sheet = document.createElement('canvas')
    sheet.width = sheet.height = 8
    const ctx = sheet.getContext('2d')!
    ctx.fillRect(0,0,4,8)
    const a = sheet.toDataURL()
    ctx.fillRect(4,0,4,3)
    return [a,sheet.toDataURL()].map(url => url.split(',')[1])
  })
  const file = (i: number) => ({ name: 'mask.png', mimeType: 'image/png', buffer: Buffer.from(png[i], 'base64') })
  await open(page)
  await category(page, 'Brush tip')
  const load = editor(page).getByLabel('PNG tip', {exact:true})
  await load.setInputFiles(file(0))
  await expect(control(page,'Select tip 1')).toBeVisible()
  await load.setInputFiles(file(1))
  await control(page,'Select tip 2').click()
  await control(page,'Move to front').click()
  await category(page, 'Stroke')
  await editor(page).getByLabel('Repeat method', {exact:true}).selectOption('alternate')
  await category(page,'Texture')
  await editor(page).getByLabel('PNG texture').setInputFiles(file(0))
  await expect(control(page,'Remove texture')).toBeVisible()
  await close(page)
  await line(page)
  const doc = await snapshot(page)
  expect(doc.tips).toHaveLength(2)
  expect(doc.operations[0]).toMatchObject({ brush:{ tip:0, extraTips:[1], textureTip:1, detail:{ repeat:'alternate',texture:'material' } } })
  await open(page)
  await control(page,'Reset to default').click()
  await close(page)
  expect(await snapshot(page)).toEqual(doc)
  await line(page)
  expect((await snapshot(page)).operations[1]).not.toHaveProperty('brush.tip')
})

test('narrow hosts fit dynamics controls and disabling closes both windows', async ({ page }) => {
  await page.setViewportSize({ width:360, height:670 })
  await host(page).getByRole('button', { name: 'Pen', exact: true }).click()
  await host(page).getByRole('tab', { name: 'Tool Property' }).click()
  await prop(page).getByRole('button', { name:'Sub Tool Detail' }).click()
  const win = editor(page)
  const categories = win.locator('nav button')
  await expect(categories).toHaveCount(19)
  for (const button of await categories.all()) {
    await button.click()
    await expect(win.getByRole('heading')).toHaveText(await button.innerText())
    expect(await win.locator('.editor-body').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  }
  await category(page, 'Brush Size')
  await trigger(win, 'Brush Size').click()
  const size = dynamics(page, 'Brush Size')
  await expect(size).toBeInViewport({ ratio: 1 })
  expect(await size.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await range(size, 'Pen pressure minimum').fill('22')
  await host(page).evaluate((el: SketchletCanvas) => el.setDisabled(true))
  await expect(size).toBeHidden()
  await expect(win).toBeHidden()
  expect((await snapshot(page)).operations).toHaveLength(0)
})

test('anti-overflow clips ink to the starting region and preserves the divider', async ({ page }) => {
  const pixels = await host(page).evaluate((el: SketchletCanvas) => {
    el.loadDocument({ version: 5, width: 1200, height: 900, operations: [
      { type: 'stroke', tool: 'pen', color: '#111111', size: 20, samples: [[.5,0,.5],[.5,1,.5]] },
      { type: 'stroke', tool: 'pen', color: '#ff0000', size: 50, samples: [[.2,.5,.5],[.8,.5,.5]],
        brush: { opacity: 100, flow: 100, hardness: 100, roundness: 100, angle: 0, spacing: 10,
          pressure: false, seed: 1, detail: { antiOverflow: true } } },
    ] })
    const canvas = el.shadowRoot!.querySelector('canvas')!
    const ctx = canvas.getContext('2d')!
    return [.3,.5,.7].map(x => Array.from(ctx.getImageData(canvas.width * x, canvas.height / 2, 1, 1).data))
  })
  expect(pixels).toEqual([[255,0,0,255],[17,17,17,255],[0,0,0,0]])
})

test('continuous spraying records stationary dabs as one undoable stroke', async ({ page }) => {
  await open(page)
  await category(page, 'Stroke')
  await editor(page).getByRole('checkbox', { name: 'Continuous spraying' }).check()
  await close(page)
  const rect = (await host(page).locator('canvas').boundingBox())!
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(350)
  await page.mouse.up()
  const doc = await snapshot(page)
  const stroke = doc.operations[0]
  if (stroke.type !== 'stroke') throw Error('missing stroke')
  expect(stroke.samples.length).toBeGreaterThan(2)
  await host(page).evaluate((el: SketchletCanvas) => el.undo())
  expect((await snapshot(page)).operations).toHaveLength(0)
})

test('an input guard locks continuous spray without waiting for another pointer event', async ({ page }) => {
  await open(page)
  await category(page, 'Stroke')
  await editor(page).getByRole('checkbox', { name: 'Continuous spraying' }).check()
  await close(page)
  const point = await center(host(page).locator('canvas'))
  await page.mouse.move(point.x, point.y)
  await page.mouse.down()
  const before = await host(page).evaluate((pad: SketchletCanvas) => {
    pad.inputGuard = () => false
    return pad.getDocument()
  })
  await expect(host(page)).toHaveAttribute('disabled', '')
  await page.mouse.up()
  expect(await snapshot(page)).toEqual(before)
})

test('pressure limits ink opacity separately from accumulating brush density', async ({ page }) => {
  const result = await host(page).evaluate((el: SketchletCanvas) => {
    const canvas = el.shadowRoot!.querySelector('canvas')!
    const sample = (detail: { opacityPressure?: number, densityPressure?: number }) => {
      el.loadDocument({ version: 5, width: 1200, height: 900, operations: [
        { type: 'stroke', tool: 'pen', color: '#ff0000', size: 60,
          samples: Array.from({ length: 81 }, (_, i) => [.1 + i / 100, .5, i < 40 ? .25 : .8]),
          brush: { opacity: 100, flow: 100, hardness: 100, roundness: 100, angle: 0, spacing: 5,
            pressure: false, seed: 1, detail } },
      ] })
      return [.3, .75].map(x => canvas.getContext('2d')!.getImageData(canvas.width * x, canvas.height / 2, 1, 1).data[3])
    }
    return { ink: sample({ opacityPressure: 100 }), flow: sample({ densityPressure: 100 }) }
  })
  expect(result.ink[0]).toBeCloseTo(64, -1)
  expect(result.ink[1]).toBeCloseTo(204, -1)
  expect(result.flow[0]).toBeGreaterThan(245)
  expect(result.flow[1]).toBeGreaterThan(245)
})
