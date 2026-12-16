import { afterEach, describe, expect, test, vi } from 'vitest'
import { maxOperations, maxSamples, surface } from '../src/contract.js'
import type { Operation, Sample, SketchDocument, Stroke } from '../src/contract.js'
import { Drawing } from '../src/core/drawing.js'
import { exportDocumentPng } from '../src/index.js'

const pen = { tool: 'pen', size: 24, color: '#2855D9' } as const
const eraser = { tool: 'eraser', size: 40, color: '#8246C7' } as const
const center: Sample = [0.5, 0.5, 0.5]
const triangle: Sample[] = [[0, 0, 0.5], [1, 0, 0.5], center]
const brushSettings = { opacity: 100, flow: 100, hardness: 100, spacing: 10, roundness: 100, angle: 0, pressure: true }

function stroke(samples: Sample[] = [center], brush: typeof pen | typeof eraser = pen): Stroke {
  return { type: 'stroke', ...brush, samples }
}

function documentOf(...operations: Operation[]): SketchDocument {
  return { version: 1, ...surface, paper: true, operations }
}

function fakeCanvas() {
  let width = 300
  let height = 150
  const backingAreas: number[] = []
  const fills: { color: string, mode: string }[] = []
  const dimensionsAtEncoding: [number, number][] = []
  const canvas = {
    get width() { return width },
    set width(value: number) {
      width = value
      backingAreas.push(width * height)
    },
    get height() { return height },
    set height(value: number) {
      height = value
      backingAreas.push(width * height)
    },
    getContext: vi.fn(),
    ownerDocument: { createElement: vi.fn() },
    toBlob: vi.fn((encode: BlobCallback, type: string) => {
      dimensionsAtEncoding.push([width, height])
      encode(new Blob([], { type }))
    }),
  }
  const context = {
    canvas,
    fillStyle: '',
    globalCompositeOperation: '',
    save: vi.fn(),
    restore: vi.fn(),
    clearRect: vi.fn(),
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    arc: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(() => fills.push({ color: context.fillStyle, mode: context.globalCompositeOperation })),
    fillRect: vi.fn(() => fills.push({ color: context.fillStyle, mode: context.globalCompositeOperation })),
    getImageData: vi.fn(),
  }
  canvas.getContext.mockReturnValue(context)
  return {
    backingAreas, canvas, context, dimensionsAtEncoding, fills,
    element: canvas as unknown as HTMLCanvasElement,
  }
}

describe('drawing history', () => {
  test('stores independent float32 snapshots, including an active dot', () => {
    const { element, context } = fakeCanvas()
    const drawing = new Drawing(element)
    expect(drawing.canUndo).toBe(false)
    expect(drawing.empty).toBe(true)
    expect(drawing.begin(eraser, center)).toBe(false)

    const brush = { ...pen, size: 24 }
    const sample: Sample = [1 / 3, 1, Number.NaN]
    expect(drawing.begin(brush, sample)).toBe(true)
    const snapshot = drawing.getDocument()
    expect(snapshot).toEqual(documentOf({ ...stroke([[Math.fround(1 / 3), 1, 0.5]]), color: '#2855d9' }))
    expect(drawing.empty).toBe(false)
    expect(drawing.canUndo).toBe(true)
    expect(context.arc.mock.calls[0].slice(0, 3)).toEqual([Math.fround(1 / 3) * 1200, 900, 12])

    brush.size = 48
    sample[0] = 0
    snapshot.operations.length = 0
    expect(drawing.begin(pen, center)).toBe(false)
    drawing.append([2, -1, Number.POSITIVE_INFINITY])
    expect(drawing.finish()).toBe(true)
    expect(drawing.finish()).toBe(false)
    expect(drawing.getDocument()).toEqual(documentOf({
      ...stroke([[Math.fround(1 / 3), 1, 0.5], [1, 0, 0.5]]), color: '#2855d9',
    }))
  })

  test('replays erasing in order and restores earlier operations when undoing clear', () => {
    const { element, context, fills } = fakeCanvas()
    const drawing = new Drawing(element)
    expect(drawing.clear()).toBe(false)
    drawing.begin(pen, center)
    drawing.finish()
    drawing.begin(eraser, center)
    drawing.finish()
    expect(drawing.empty).toBe(false)
    expect(drawing.clear()).toBe(true)
    expect(drawing.empty).toBe(true)
    expect(drawing.clear()).toBe(false)
    expect(drawing.begin(eraser, center)).toBe(false)
    expect(drawing.undo()).toBe(true)
    expect(drawing.empty).toBe(false)
    expect(fills.slice(-2)).toEqual([
      { color: '#2855d9', mode: 'source-over' },
      { color: '#8246c7', mode: 'destination-out' },
    ])

    fills.length = 0
    expect(drawing.undo()).toBe(true)
    expect(drawing.redo()).toBe(true)
    expect(fills.slice(-2)).toEqual([
      { color: '#2855d9', mode: 'source-over' },
      { color: '#8246c7', mode: 'destination-out' },
    ])
    fills.length = 0
    context.clearRect.mockClear()
    expect(drawing.redo()).toBe(true)
    expect(drawing.empty).toBe(true)
    expect(fills).toHaveLength(0)
    expect(context.clearRect).toHaveBeenCalledOnce()
    expect(drawing.undo()).toBe(true)

    drawing.begin(pen, center)
    drawing.finish()
    expect(fills.at(-1)).toEqual({ color: '#2855d9', mode: 'source-over' })
    expect(drawing.undo()).toBe(true)
    expect(drawing.undo()).toBe(true)
    expect(drawing.undo()).toBe(true)
    expect(drawing.canUndo).toBe(false)
    expect(drawing.undo()).toBe(false)
  })

  test('restores mixed operations, brush data and document versions in order', () => {
    const { canvas, element } = fakeCanvas()
    canvas.getContext.mockReturnValue(null)
    const drawing = new Drawing(element)
    const checkpoints: { document: SketchDocument, empty: boolean }[] = []
    const save = () => checkpoints.push({ document: drawing.getDocument(), empty: drawing.empty })
    expect(drawing.canRedo).toBe(false)
    expect(drawing.redo()).toBe(false)
    save()
    drawing.begin(pen, center)
    drawing.finish()
    save()
    drawing.figure(triangle, pen.color, 24, 60, false)
    save()
    drawing.figure(triangle, pen.color, 24, 60, true)
    save()
    const mask = new Uint8Array(surface.width * surface.height)
    mask.set([127, 127, 0, 255])
    drawing.area(mask, pen.color, 90)
    save()
    const brush = {
      ...brushSettings, seed: 123, detail: { postCorrection: 100, sizeTilt: 40 },
      tip: { width: 1, height: 1, alpha: '/w==' },
    }
    drawing.begin({ ...pen, brush }, triangle[0], { tilt: 0.25, speed: 0.1, azimuth: 30 })
    drawing.append(center, { tilt: 0.75, speed: 0.9, azimuth: -60 })
    drawing.append(triangle[1])
    drawing.finish()
    save()
    drawing.clear()
    save()
    drawing.begin(pen, center)
    drawing.finish()
    save()
    drawing.clear()
    save()

    expect(checkpoints.map(checkpoint => checkpoint.document.version)).toEqual([1, 1, 2, 3, 4, 5, 5, 5, 5])
    expect(checkpoints.map(checkpoint => checkpoint.empty)).toEqual([true, false, false, false, false, false, true, false, true])
    const check = ({ document, empty }: typeof checkpoints[number]) => {
      expect(drawing.getDocument()).toEqual(document)
      expect(drawing.empty).toBe(empty)
      expect(drawing.canClear).toBe(!empty)
    }
    for (const checkpoint of checkpoints.slice(0, -1).reverse()) {
      expect(drawing.undo()).toBe(true)
      expect(drawing.canRedo).toBe(true)
      check(checkpoint)
    }
    expect(drawing.canUndo).toBe(false)
    for (const checkpoint of checkpoints.slice(1)) {
      expect(drawing.redo()).toBe(true)
      expect(drawing.canUndo).toBe(true)
      check(checkpoint)
    }
    expect(drawing.canRedo).toBe(false)
    expect(drawing.redo()).toBe(false)
  })

  test('undoes and redoes an active stroke and preserves redo across rejected edits', () => {
    const { element } = fakeCanvas()
    const drawing = new Drawing(element)
    drawing.begin(pen, center)
    drawing.append(triangle[0])
    const active = drawing.getDocument()
    expect(drawing.undo()).toBe(true)
    expect(drawing.begin(eraser, center)).toBe(false)
    expect(drawing.begin({ ...pen, size: 0 }, center)).toBe(false)
    expect(drawing.figure(triangle.slice(0, 2), pen.color, 24, 100, true)).toBe(false)
    expect(drawing.area(new Uint8Array(surface.width * surface.height), pen.color, 100)).toBe(false)
    expect(drawing.clear()).toBe(false)
    expect(() => drawing.loadDocument(null)).toThrow(TypeError)
    expect(drawing.getDocument()).toEqual(documentOf())
    expect(drawing.canRedo).toBe(true)
    expect(drawing.redo()).toBe(true)
    expect(drawing.getDocument()).toEqual(active)
    expect(drawing.append(triangle[1])).toBe(false)
  })

  const newEdits: [string, (drawing: Drawing) => void][] = [
    ['beginning a stroke', drawing => { expect(drawing.begin(pen, center)).toBe(true) }],
    ['placing a figure', drawing => { expect(drawing.figure(triangle, pen.color, 24, 100, true)).toBe(true) }],
    ['filling an area', drawing => {
      const mask = new Uint8Array(surface.width * surface.height)
      mask[0] = 255
      expect(drawing.area(mask, pen.color, 100)).toBe(true)
    }],
    ['clearing the drawing', drawing => { expect(drawing.clear()).toBe(true) }],
    ['loading a valid document', drawing => drawing.loadDocument(drawing.getDocument())],
  ]

  test.each(newEdits)('discards redo when %s', (_, edit) => {
    const { canvas, element } = fakeCanvas()
    canvas.getContext.mockReturnValue(null)
    const drawing = new Drawing(element)
    drawing.loadDocument(documentOf(stroke(), stroke(triangle)))
    expect(drawing.undo()).toBe(true)
    expect(drawing.canRedo).toBe(true)
    edit(drawing)
    expect(drawing.canRedo).toBe(false)
    expect(drawing.redo()).toBe(false)
  })

  test('restores the tip budget on redo and keeps it available to a new branch on undo', () => {
    const { canvas, element } = fakeCanvas()
    canvas.getContext.mockReturnValue(null)
    const drawing = new Drawing(element)
    const suffix = '\0'.repeat(256 * 256 - 1)
    const tips = Array.from({ length: 65 }, (_, index) => ({
      width: 256, height: 256, alpha: btoa(String.fromCharCode(index) + suffix),
    }))
    const operations: Stroke[] = tips.slice(0, -1).map((_, tip) => ({ ...stroke(), brush: { ...brushSettings, tip } }))
    const replacement = { ...pen, brush: { ...brushSettings, tip: tips[64] } }
    drawing.loadDocument({ ...surface, version: 2, operations, tips: tips.slice(0, -1) })
    expect(drawing.clear()).toBe(true)
    expect(drawing.undo()).toBe(true)
    expect(drawing.begin(replacement, center)).toBe(false)
    expect(drawing.undo()).toBe(true)
    expect(drawing.getDocument().tips).toHaveLength(63)
    expect(drawing.redo()).toBe(true)
    expect(drawing.getDocument().tips).toHaveLength(64)
    expect(drawing.begin(replacement, center)).toBe(false)
    expect(drawing.redo()).toBe(true)
    expect(drawing.empty).toBe(true)
    expect(drawing.undo()).toBe(true)
    expect(drawing.undo()).toBe(true)
    expect(drawing.begin(replacement, center)).toBe(true)
    expect(drawing.canRedo).toBe(false)
    expect(drawing.getDocument().tips?.at(-1)).toEqual(tips[64])
  })

  test('rejects invalid loads atomically and replaces an active stroke on valid load', () => {
    const { element, context } = fakeCanvas()
    const drawing = new Drawing(element)
    drawing.begin(pen, center)
    const prior = drawing.getDocument()
    const invalidDocuments = [
      { ...prior, version: 2 },
      { ...prior, width: 1600 },
      documentOf(stroke(), { type: 'stroke', tool: 'pen', size: 1.5, color: '#123456', samples: [center] }),
      documentOf({ ...stroke(), color: '#123456\n' }),
      documentOf(stroke([[0, 0, 2]])),
      documentOf(stroke([[0, 0, Number.NaN]])),
      documentOf(stroke([])),
      { ...prior, operations: [{ ...stroke(), samples: [[0, 0, 0.5, 0.5]] }] },
      { ...prior, operations: [{ ...stroke(), tool: 'marker' }] },
    ]
    for (const invalid of invalidDocuments) {
      expect(() => drawing.loadDocument(invalid)).toThrow()
      expect(drawing.getDocument()).toEqual(prior)
    }
    expect(context.clearRect).not.toHaveBeenCalled()
    drawing.append([0.25, 0.25, 0.5])
    expect(drawing.finish()).toBe(true)

    const loaded = documentOf(stroke(), { type: 'clear' }, stroke([[0, 0, 1]], eraser))
    drawing.begin(pen, center)
    drawing.loadDocument(loaded)
    expect(drawing.finish()).toBe(false)
    expect(drawing.empty).toBe(true)
    expect(drawing.canUndo).toBe(true)
    const replacement = drawing.getDocument()
    loaded.operations.length = 0
    drawing.loadDocument(replacement)
    expect(drawing.getDocument()).toEqual(replacement)
    expect(drawing.undo()).toBe(true)
    expect(drawing.undo()).toBe(true)
    expect(drawing.empty).toBe(false)
  })

  test('enforces the operation budget and the total sample budget', () => {
    const { canvas, element } = fakeCanvas()
    canvas.getContext.mockReturnValue(null)
    const drawing = new Drawing(element)
    const template = stroke()
    const fullHistory = Array.from({ length: maxOperations }, () => template)
    expect(() => drawing.loadDocument(documentOf(...fullHistory, stroke()))).toThrow(RangeError)
    drawing.loadDocument(documentOf(...fullHistory))
    expect(drawing.begin(pen, center)).toBe(false)
    expect(drawing.clear()).toBe(false)
    expect(drawing.undo()).toBe(true)
    expect(drawing.redo()).toBe(true)
    expect(drawing.begin(pen, center)).toBe(false)
    expect(drawing.clear()).toBe(false)
    expect(drawing.undo()).toBe(true)
    expect(drawing.begin(pen, center)).toBe(true)
    drawing.finish()

    const fullStroke = stroke(Array.from({ length: maxSamples }, () => center))
    expect(() => drawing.loadDocument(documentOf(fullStroke, { type: 'clear' }, stroke()))).toThrow(RangeError)
    drawing.loadDocument(documentOf(fullStroke))
    expect(drawing.begin(pen, center)).toBe(false)
    expect(drawing.clear()).toBe(true)
    expect(drawing.undo()).toBe(true)
    expect(drawing.undo()).toBe(true)
    expect(drawing.redo()).toBe(true)
    expect(drawing.begin(pen, center)).toBe(false)
    expect(drawing.redo()).toBe(true)
    expect(drawing.empty).toBe(true)
    expect(drawing.begin(pen, center)).toBe(false)
    expect(drawing.undo()).toBe(true)
    expect(drawing.undo()).toBe(true)
    expect(drawing.begin(pen, center)).toBe(true)
  })
})

describe('drawing projection', () => {
  test('activates variable diameter once and connects successive widths', () => {
    const { element, context } = fakeCanvas()
    const drawing = new Drawing(element)
    drawing.begin(pen, [0.25, 0.25, 0.3])
    drawing.append([0.5, 0.5, 0.35])
    drawing.append([0.75, 0.75, 0.8])
    expect(context.clearRect).toHaveBeenCalledTimes(1)
    const arcs = context.arc.mock.calls
    expect(arcs[0].slice(0, 3)).toEqual([300, 225, 12])
    expect(arcs[1][2]).toBeCloseTo(9.6)
    expect(arcs[2][2]).toBeCloseTo(10.2)
    expect(arcs[3][2]).toBeCloseTo(15.6)
    expect(context.moveTo).toHaveBeenCalledTimes(2)
    expect(context.closePath).toHaveBeenCalledTimes(2)
    drawing.finish()

    context.arc.mockClear()
    drawing.begin(eraser, [0.25, 0.75, 0.1])
    drawing.append([0.75, 0.25, 0.9])
    expect(context.clearRect).toHaveBeenCalledTimes(1)
    expect(context.arc.mock.calls.map((call) => call[2])).toEqual([20, 20])

    const restored = fakeCanvas()
    new Drawing(restored.element).loadDocument(drawing.getDocument())
    expect(restored.context.arc.mock.calls.map((call) => call[2])).toEqual([
      arcs[1][2], arcs[2][2], arcs[3][2], 20, 20,
    ])
  })

  test('preserves the document on resize and never expands both backing axes at once', () => {
    const { backingAreas, element, context } = fakeCanvas()
    const drawing = new Drawing(element)
    drawing.begin(pen, center)
    drawing.append([1, 0, 0.52])
    const snapshot = drawing.getDocument()
    drawing.resize(1200, 1200)
    expect(context.setTransform).toHaveBeenLastCalledWith(1, 0, 0, 1, 0, 150)
    expect(context.rect).toHaveBeenLastCalledWith(0, 0, 1200, 900)
    expect(context.clip).toHaveBeenCalled()
    expect(context.arc.mock.calls.map((call) => call[2])).toEqual([12, 12, 12, 12])
    drawing.resize(1600, 2400)
    drawing.resize(2400, 1600)
    drawing.resize(1600, 2400)
    const assignments = backingAreas.length
    drawing.resize(1600, 2400)
    expect(backingAreas).toHaveLength(assignments)
    expect(Math.max(...backingAreas)).toBeLessThanOrEqual(4_000_000)
    expect(drawing.getDocument()).toEqual(snapshot)
  })
})

describe('PNG export', () => {
  test('replays active ink and erasing above a solid background, then releases the export canvas', async () => {
    const live = fakeCanvas()
    const output = fakeCanvas()
    live.canvas.ownerDocument.createElement.mockReturnValue(output.canvas)
    const drawing = new Drawing(live.element)
    drawing.begin(pen, center)
    drawing.finish()
    drawing.begin(eraser, center)
    drawing.finish()
    drawing.begin(pen, [0, 0, 0.5])
    const before = drawing.getDocument()

    const blob = await drawing.exportPng({ width: 400, height: 300, background: '#FFEEEE' })
    expect(blob.type).toBe('image/png')
    expect(output.dimensionsAtEncoding).toEqual([[400, 300]])
    expect(output.fills).toEqual([
      { color: '#2855d9', mode: 'source-over' },
      { color: '#8246c7', mode: 'destination-out' },
      { color: '#2855d9', mode: 'source-over' },
      { color: '#ffeeee', mode: 'destination-over' },
    ])
    expect([output.canvas.width, output.canvas.height]).toEqual([0, 0])
    expect(drawing.getDocument()).toEqual(before)
    expect(drawing.finish()).toBe(true)
  })

  test('defaults to an intrinsic export with white Paper and rejects bad options before allocating', async () => {
    const live = fakeCanvas()
    const output = fakeCanvas()
    live.canvas.ownerDocument.createElement.mockReturnValue(output.canvas)
    const drawing = new Drawing(live.element)
    for (const options of [
      { width: 400 }, { height: 300 }, { width: 0, height: 0 }, { width: 4.4, height: 3.3 },
      { width: 401, height: 300 }, { width: 2400, height: 1800 }, { background: 'red' }, { background: '#101010\n' },
    ]) {
      await expect(drawing.exportPng(options)).rejects.toThrow()
    }
    expect(live.canvas.ownerDocument.createElement).not.toHaveBeenCalled()
    await expect(drawing.exportPng()).resolves.toBeInstanceOf(Blob)
    expect(output.dimensionsAtEncoding).toEqual([[1200, 900]])
    expect(output.fills).toEqual([{ color: '#ffffff', mode: 'destination-over' }])
    expect(output.context.getImageData).not.toHaveBeenCalled()
    expect([output.canvas.width, output.canvas.height]).toEqual([0, 0])
  })

  test('releases the export surface when the context or encoded blob is unavailable', async () => {
    const live = fakeCanvas()
    const output = fakeCanvas()
    live.canvas.ownerDocument.createElement.mockReturnValue(output.canvas)
    const drawing = new Drawing(live.element)
    output.canvas.getContext.mockReturnValue(null)
    await expect(drawing.exportPng()).rejects.toThrow('2D context')
    expect([output.canvas.width, output.canvas.height]).toEqual([0, 0])

    output.canvas.getContext.mockReturnValue(output.context)
    output.canvas.toBlob.mockImplementation((encode) => encode(null))
    await expect(drawing.exportPng()).rejects.toThrow('encode')
    expect([output.canvas.width, output.canvas.height]).toEqual([0, 0])
  })
})

describe('standalone document PNG export', () => {
  afterEach(() => vi.unstubAllGlobals())

  test('validates untrusted documents and options before allocating a canvas', async () => {
    const createElement = vi.fn()
    vi.stubGlobal('document', { createElement })
    const valid = documentOf(stroke())
    for (const invalid of [null, { ...valid, version: 2 }, documentOf(stroke([[0, 0, Infinity]]))]) {
      await expect(exportDocumentPng(invalid, { skipEmpty: true })).rejects.toThrow(TypeError)
    }
    const tooManyOperations = { ...valid, operations: Array(maxOperations + 1).fill({ type: 'clear' }) }
    await expect(exportDocumentPng(tooManyOperations, { skipEmpty: true })).rejects.toThrow(RangeError)
    await expect(exportDocumentPng(documentOf(), null!)).rejects.toThrow(TypeError)
    await expect(exportDocumentPng(documentOf(), { skipEmpty: 'true' as unknown as boolean })).rejects.toThrow(TypeError)
    await expect(exportDocumentPng(documentOf(), { skipEmpty: true, width: 2400, height: 1800 })).rejects.toThrow(RangeError)
    await expect(exportDocumentPng(documentOf(), { skipEmpty: true, background: 'white' })).rejects.toThrow(TypeError)
    expect(createElement).not.toHaveBeenCalled()
  })

  test('releases an invisible export before applying a background or encoding', async () => {
    const output = fakeCanvas()
    const createElement = vi.fn(() => output.canvas)
    vi.stubGlobal('document', { createElement })
    const options = { width: 4, height: 3, background: '#ffffff', skipEmpty: true }
    const erase = stroke([center], eraser)
    await expect(exportDocumentPng(documentOf(stroke(), { type: 'clear' }, erase), options)).resolves.toBeNull()
    expect(createElement).not.toHaveBeenCalled()

    const data = new Uint8ClampedArray(4 * options.width * options.height)
    data[0] = 255
    output.context.getImageData.mockReturnValue({ data })
    await expect(exportDocumentPng(documentOf(stroke(), erase), options)).resolves.toBeNull()
    expect(output.context.getImageData).toHaveBeenCalledOnce()
    expect(output.context.getImageData).toHaveBeenCalledWith(0, 0, 4, 3)
    expect(output.context.fillRect).not.toHaveBeenCalled()
    expect(output.canvas.toBlob).not.toHaveBeenCalled()
    expect([output.canvas.width, output.canvas.height]).toEqual([0, 0])

    output.context.getImageData.mockClear()
    await expect(exportDocumentPng(documentOf(stroke(), erase), { ...options, skipEmpty: false }))
      .resolves.toBeInstanceOf(Blob)
    expect(output.context.getImageData).not.toHaveBeenCalled()
  })
})
