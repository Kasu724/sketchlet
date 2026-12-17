import type { SketchletCanvas } from 'sketchlet'
import { expect, test, type Page } from '@playwright/test'

const pad = (page: Page) => page.locator('sketchlet-canvas')
const canvas = (page: Page) => pad(page).locator('canvas')

async function waitForResize(page: Page) {
  await expect.poll(() => canvas(page).evaluate((el: HTMLCanvasElement) =>
    el.width === Math.floor(el.getBoundingClientRect().width))).toBe(true)
}

async function drawLine(page: Page) {
  const box = (await canvas(page).boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width / 4, y)
  await page.mouse.down()
  // An odd step count keeps the center pixel inside a segment, clear of antialiased joins.
  await page.mouse.move(box.x + box.width * 0.75, y, { steps: 9 })
  await page.mouse.up()
}

async function centerPixel(page: Page) {
  return canvas(page).evaluate((el: HTMLCanvasElement) =>
    Array.from(el.getContext('2d')!.getImageData(el.width / 2, el.height / 2, 1, 1).data))
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(canvas(page)).toBeVisible()
  await pad(page).evaluate((el: SketchletCanvas) => {
    el.style.width = '480px'
    el.penSize = 24
    el.color = '#EE4400'
    el.scrollIntoView()
  })
  await waitForResize(page)
})

test('live ink, replay, erasing, overdrawing and PNG agree', async ({ page }) => {
  await drawLine(page)
  const ink = [238, 68, 0, 255]
  expect(await centerPixel(page)).toEqual(ink)
  const sketch = await pad(page).evaluate((el: SketchletCanvas) => el.getDocument())
  for (const width of [328, 720, 480]) {
    await pad(page).evaluate((el: SketchletCanvas, w) => { el.style.width = w + 'px' }, width)
    await waitForResize(page)
    expect(await centerPixel(page)).toEqual(ink)
    expect(await pad(page).evaluate((el: SketchletCanvas) => el.getDocument())).toEqual(sketch)
  }

  await pad(page).evaluate((el: SketchletCanvas) => { el.tool = 'eraser' })
  await canvas(page).click()
  expect((await centerPixel(page))[3]).toBe(0)
  const images = await pad(page).evaluate(async (el: SketchletCanvas) => {
    const results = []
    for (const background of ['transparent', '#123456']) {
      const blob = await el.exportPng({ background, width: 400, height: 300 })
      const image = new Image()
      image.src = URL.createObjectURL(blob)
      await image.decode()
      URL.revokeObjectURL(image.src)
      const output = document.createElement('canvas')
      output.width = 400
      output.height = 300
      const ctx = output.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      const pixel = (x: number) => Array.from(ctx.getImageData(x, 150, 1, 1).data)
      results.push([blob.type, image.width, image.height, pixel(120), pixel(200)])
    }
    return results
  })
  expect(images).toEqual([
    ['image/png', 400, 300, ink, [0, 0, 0, 0]],
    ['image/png', 400, 300, ink, [18, 52, 86, 255]],
  ])
  await pad(page).evaluate((el: SketchletCanvas) => { el.tool = 'pen' })
  await canvas(page).click()
  expect(await centerPixel(page)).toEqual(ink)
  await pad(page).evaluate((el: SketchletCanvas) => { el.undo() })
  expect((await centerPixel(page))[3]).toBe(0)
  await pad(page).evaluate((el: SketchletCanvas) => { el.undo() })
  expect(await centerPixel(page)).toEqual(ink)
})

test('host operations notify once, reject invalid loads atomically and work while locked', async ({ page }) => {
  await page.evaluate(() => {
    document.body.addEventListener('sketchlet-change', event => {
      if (!event.composed) throw Error('non-composed change')
      document.body.dataset.log = (document.body.dataset.log ?? '') +
        [event.detail.version, event.detail.reason, event.detail.empty].join('/') + ' '
    })
  })
  await drawLine(page)
  await pad(page).evaluate((el: SketchletCanvas) => el.setDisabled(true))
  await drawLine(page)
  const results = await pad(page).evaluate((el: SketchletCanvas) => {
    const doc = el.getDocument()
    const copy = el.getDocument()
    copy.operations.length = 0
    let rejected = false
    try { el.loadDocument({ ...doc, version: 1 }) } catch { rejected = true }
    const intact = JSON.stringify(doc) === JSON.stringify(el.getDocument())
    const changes = [el.clear(), el.clear(), el.undo(), el.undo(), el.undo(), el.redo(), el.redo(), el.redo()]
    el.loadDocument(doc)
    return [doc.operations.length, rejected, intact, changes, document.body.dataset.log]
  })
  expect(results).toEqual([1, true, true, [true, false, true, true, false, true, true, false],
    '2/stroke/false 2/clear/true 2/undo/false 1/undo/true 2/redo/false 2/redo/true 2/load/false '])
  expect(await centerPixel(page)).toEqual([238, 68, 0, 255])
})

test('interrupted strokes survive capture loss, lock and reattachment', async ({ page }) => {
  const counts = await pad(page).evaluate((el: SketchletCanvas) => {
    const target = el.shadowRoot!.querySelector('canvas')!
    const { x, y } = target.getBoundingClientRect()
    const fire = (type: string, pointerId = 5, distance = 10) => {
      target.dispatchEvent(new PointerEvent(type, {
        pointerId, pointerType: 'pen', isPrimary: true, buttons: 1,
        clientX: x + distance, clientY: y + 10, pressure: 0.3,
      }))
    }
    const counts: number[] = []
    for (const end of ['pointercancel', 'lostpointercapture', 'lock', 'remove']) {
      fire('pointerdown')
      fire('pointerdown', 6)
      fire('pointermove', 6, 20)
      fire('pointermove', 5, 30)
      if (end === 'lock') {
        el.disabled = true
        el.disabled = false
      } else if (end === 'remove') {
        const parent = el.parentElement!
        el.remove()
        parent.append(el)
      } else fire(end)
      fire('pointermove', 5, 60)
      fire('pointerup')
      counts.push(el.getDocument().operations.length)
    }
    return [counts, el.getDocument().operations.map(op => op.type === 'stroke' && op.samples.length)]
  })
  expect(counts).toEqual([[1, 2, 3, 4], [2, 2, 2, 2]])
})

test('PNG rejects invalid dimensions, invalid color, missing context and null blob', async ({ page }) => {
  const failures = await pad(page).evaluate(async (el: SketchletCanvas) => {
    const options = [{ width: 2400, height: 1800 }, { width: 40 }, { width: 0, height: 0 },
      { width: 200, height: 200 }, { background: 'red' }]
    const result = []
    const rejected = (promise: Promise<Blob>) => promise.then(() => false, () => true)
    for (const option of options) result.push(await rejected(el.exportPng(option)))
    const proto = HTMLCanvasElement.prototype
    const { getContext, toBlob } = proto
    try {
      Object.defineProperty(proto, 'getContext', { configurable: true, value: () => null })
      result.push(await rejected(el.exportPng()))
      Object.defineProperty(proto, 'getContext', { configurable: true, value: getContext })
      proto.toBlob = callback => callback(null)
      result.push(await rejected(el.exportPng()))
    } finally {
      Object.defineProperty(proto, 'getContext', { configurable: true, writable: true, value: getContext })
      proto.toBlob = toBlob
    }
    return result
  })
  expect(failures).toEqual(Array(7).fill(true))
})

test('a synchronous stroke listener can replace history during undo or clear', async ({ page }) => {
  for (const action of ['undo', 'clear'] as const) {
    const result = await pad(page).evaluate((el: SketchletCanvas, action) => {
      const target = el.shadowRoot!.querySelector('canvas')!
      const dot = { type: 'stroke', tool: 'pen', color: '#ababab', size: 5, samples: [[0.1, 0.1, 0.5]] }
      el.addEventListener('sketchlet-change', () => {
        el.loadDocument({ version: 1, width: 1200, height: 900, operations: [dot] })
      }, { once: true })
      target.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 12, isPrimary: true, buttons: 1 }))
      const changed = el[action]()
      const operations = el.getDocument().operations
      return [changed, operations.length, operations[0]?.type]
    }, action)
    expect(result).toEqual([false, 1, 'stroke'])
  }
})

test('a full history exposes the limit and recovers with undo', async ({ page }) => {
  await pad(page).evaluate((el: SketchletCanvas) => {
    const dot = { type: 'stroke', tool: 'pen', color: '#123456', size: 5, samples: [[0.1, 0.1, 0.5]] }
    el.loadDocument({ version: 1, width: 1200, height: 900, operations: Array(10000).fill(dot) })
  })
  await expect(pad(page).getByText('History full.', { exact: false })).toBeVisible()
  await expect(pad(page).getByRole('button', { name: 'Clear' })).toBeDisabled()
  await pad(page).getByRole('button', { name: 'Undo' }).click()
  await expect(pad(page).getByRole('button', { name: 'Clear' })).toBeEnabled()
  await expect(canvas(page)).toHaveAttribute('aria-disabled', 'false')
})
