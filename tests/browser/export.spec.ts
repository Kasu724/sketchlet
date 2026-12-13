import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import type { SketchDocument, Stroke } from 'sketchlet'

const modulePath = fileURLToPath(new URL('../../dist/index.js', import.meta.url)).replaceAll('\\', '/')
const libraryUrl = `/@fs/${modulePath}`

test.beforeEach(async ({ page }) => {
  await page.route('**/export-test.html', (route) => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Sketchlet document export</title>',
  }))
  await page.goto('/export-test.html')
})

test('exports isolated documents and skips cleared or fully erased ink before adding a background', async ({ page }) => {
  const results = await page.evaluate(async (libraryUrl) => {
    const { exportDocumentPng } = await import(libraryUrl) as typeof import('sketchlet')
    const pen: Stroke = { type: 'stroke', tool: 'pen', size: 24, color: '#123456', samples: [[0.5, 0.5, 0.5]] }
    const eraser: Stroke = { ...pen, tool: 'eraser', size: 80 }
    const blank: SketchDocument = { version: 1, width: 1200, height: 900, operations: [] }
    const cleared: SketchDocument = { ...blank, operations: [pen, { type: 'clear' }, eraser] }
    const erased: SketchDocument = { ...blank, operations: [pen, eraser] }
    const painted: SketchDocument = { ...blank, operations: [pen, eraser, pen] }
    const options = { width: 400, height: 300, background: '#ffffff', skipEmpty: true }
    const empty = await Promise.all([blank, cleared, erased].map(doc => exportDocumentPng(doc, options)))
    const restored = await exportDocumentPng(painted, options)
    const unchangedDefault = await exportDocumentPng(erased)
    return {
      empty, restored: restored?.type, unchangedDefault: unchangedDefault?.type,
      registered: customElements.get('sketchlet-canvas') !== undefined,
      attached: document.body.children.length,
    }
  }, libraryUrl)
  expect(results).toEqual({
    empty: [null, null, null], restored: 'image/png', unchangedDefault: 'image/png',
    registered: false, attached: 0,
  })
})

test('round-trips a detached element snapshot to the same white PNG pixels', async ({ page }) => {
  const results = await page.evaluate(async (libraryUrl) => {
    const { exportDocumentPng, registerSketchlet } = await import(libraryUrl) as typeof import('sketchlet')
    registerSketchlet()
    const element = document.createElement('sketchlet-canvas')
    element.loadDocument({
      version: 1, width: 1200, height: 900, operations: [
        { type: 'stroke', tool: 'pen', size: 24, color: '#2855D9', samples: [[0.25, 0.5, 0.25], [0.75, 0.5, 0.75]] },
        { type: 'stroke', tool: 'eraser', size: 80, color: '#123456', samples: [[0.5, 0.5, 0.5]] },
      ],
    })
    const saved = JSON.stringify(element.getDocument())
    const options = { width: 400, height: 300, background: '#FFFFFF' }
    const standalone = await exportDocumentPng(JSON.parse(saved), { ...options, skipEmpty: true })
    if (!standalone) throw new Error('Partially erased ink disappeared')

    const readPng = async (blob: Blob) => {
      const url = URL.createObjectURL(blob)
      try {
        const image = new Image()
        image.src = url
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext('2d')!
        context.drawImage(image, 0, 0)
        const pixel = (x: number, y: number) => Array.from(context.getImageData(x, y, 1, 1).data)
        return [blob.type, image.width, image.height, pixel(120, 150), pixel(200, 150), pixel(0, 0)]
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    return {
      standalone: await readPng(standalone), element: await readPng(await element.exportPng(options)),
      intact: JSON.stringify(element.getDocument()) === saved, attached: element.isConnected,
    }
  }, libraryUrl)
  const expected = ['image/png', 400, 300, [40, 85, 217, 255], [255, 255, 255, 255], [255, 255, 255, 255]]
  expect(results).toEqual({ standalone: expected, element: expected, intact: true, attached: false })
})
