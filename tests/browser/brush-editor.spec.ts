import { expect, test, type Page } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import type { SketchletCanvas } from 'sketchlet'

const host = (page: Page) => page.locator('sketchlet-canvas')
const editor = (page: Page) => host(page).getByRole('dialog', { name: 'Sub Tool Detail' })
const prop = (page: Page) => host(page).locator('.brush-quick')
const control = (page: Page, name: string) => editor(page).getByRole('button', { name, exact: true })
const category = (page: Page, name: string) => editor(page).locator('nav').getByRole('button', { name, exact: true }).click()
const snapshot = (page: Page) => host(page).evaluate((el: SketchletCanvas) => el.getDocument())
const open = (page: Page) => host(page).getByRole('button', { name: 'Brush editor', exact: true }).click()
const close = (page: Page) => control(page, 'Close brush editor').click()
const set = (page: Page, name: string, value: number) =>
  editor(page).getByRole('slider', { name, exact: true }).fill(String(value))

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
  await control(page, 'Soft').click()
  const middle = win.getByRole('slider', { name: 'Output at 50% pressure' })
  await middle.press('ArrowUp')
  await expect(middle).toHaveAttribute('aria-valuenow', '74')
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
  await expect(middle).toHaveAttribute('aria-valuenow', '74')
  await close(page)
  await line(page)
  expect((await snapshot(page)).operations[0]).toMatchObject({
    size: 84, brush: { detail: { pressureCurve: [0,50,74,90,100], adjustSpeed: true } },
  })
  await host(page).getByRole('button', { name: 'Eraser', exact: true }).click()
  await host(page).getByRole('tab', { name: 'Tool Property' }).click()
  await expect(prop(page).getByRole('checkbox', { name: 'Adjust by speed' })).toHaveCount(0)
})

test('independent pen response curves enable their own dynamics and persist on new strokes', async ({ page }) => {
  await open(page)
  const win = editor(page)
  const band = win.getByAltText('Brush preview')
  const expand = (name: string) => win.locator('summary').getByText(name, { exact: true }).click()
  const point = (curve: string, input: string) => win.getByRole('group', { name: curve, exact: true })
    .getByRole('slider', { name: 'Output at ' + input, exact: true })

  await win.getByRole('checkbox', { name: 'Size by pressure' }).uncheck()
  await expect(band).toHaveAttribute('src', /^data:image/)
  const before = await band.getAttribute('src')
  await point('Size pressure curve', '50% pressure').press('Shift+ArrowDown')
  await expect(win.getByRole('checkbox', { name: 'Size by pressure' })).toBeChecked()
  await expect(band).not.toHaveAttribute('src', before!)
  await set(page, 'Max size by tilt', 150)
  await expand('Size tilt curve')
  await point('Size tilt curve', 'horizontal tilt (90°)').press('End')
  await expect(win.getByRole('slider', { name: 'Size by tilt', exact: true })).toHaveValue('0')

  await category(page, 'Ink')
  await set(page, 'Opacity by tilt', 35)
  await expand('Opacity tilt curve')
  await point('Opacity tilt curve', 'upright tilt (0°)').press('Shift+ArrowDown')
  await expect(win.getByRole('slider', { name: 'Opacity by tilt', exact: true })).toHaveValue('35')
  await expand('Opacity pressure curve')
  await point('Opacity pressure curve', '25% pressure').press('ArrowUp')
  await expect(win.getByRole('slider', { name: 'Opacity by pressure', exact: true })).toHaveValue('100')

  await category(page, 'Brush tip')
  await set(page, 'Density by velocity', 42)
  await expand('Thickness pressure curve')
  await point('Thickness pressure curve', '50% pressure').press('Home')
  await expand('Density pressure curve')
  await point('Density pressure curve', '75% pressure').press('End')
  await expand('Density tilt curve')
  const tiltPlot = win.getByRole('group', { name: 'Density tilt curve', exact: true }).locator('.curve-plot')
  await tiltPlot.scrollIntoViewIfNeeded()
  const { x, y, width, height } = (await tiltPlot.boundingBox())!
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + width / 2, y + height + 20)
  await page.mouse.up()
  const middle = point('Density tilt curve', '45° tilt')
  await expect(middle).toHaveAttribute('aria-valuenow', '0')
  await middle.press('Shift+ArrowUp')
  await expect(win.getByRole('slider', { name: 'Thickness by pressure', exact: true })).toHaveValue('100')
  await expect(win.getByRole('slider', { name: 'Density by tilt', exact: true })).toHaveValue('100')

  await category(page, 'Ink')
  await expand('Opacity pressure curve')
  await expect(point('Opacity pressure curve', '25% pressure')).toHaveAttribute('aria-valuetext', '26% output')
  await close(page)
  await line(page)
  expect((await snapshot(page)).operations[0]).toMatchObject({ brush: { pressure: true, detail: {
    pressureCurve: [0, 25, 40, 75, 100],
    sizeTiltMax: 150,
    sizeTiltCurve: [100, 75, 50, 25, 100],
    opacityPressure: 100,
    opacityPressureCurve: [0, 26, 50, 75, 100],
    opacityTilt: 35,
    opacityTiltCurve: [90, 75, 50, 25, 0],
    densityPressure: 100,
    densityPressureCurve: [0, 25, 50, 100, 100],
    densityTilt: 100,
    densityTiltCurve: [100, 75, 10, 25, 0],
    densitySpeed: 42,
    thicknessPressure: 100,
    thicknessPressureCurve: [0, 25, 0, 75, 100],
  } } })
})

test('spray, texture, dual tips, jitter, motion, taper and watercolor replay identically after a document round trip', async ({ page }) => {
  await open(page)
  await set(page, 'Brush size', 80)
  await set(page, 'Size by tilt', 15)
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

test('narrow hosts can edit every category and locking closes the floating window', async ({ page }) => {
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
  await host(page).evaluate((el: SketchletCanvas) => el.setDisabled(true))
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
