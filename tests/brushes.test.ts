import { describe, expect, test } from 'vitest'
import { surface } from '../src/contract.js'
import type { BrushDetail, BrushSettings, Operation, Sample, SketchDocument, Stroke } from '../src/contract.js'
import { Drawing } from '../src/core/drawing.js'

const center: Sample = [0.5, 0.5, 0.5]
const pen = { tool: 'pen', size: 20, color: '#123456' } as const
const settings: Omit<BrushSettings, 'tip' | 'textureTip' | 'dualTip' | 'extraTips'> = {
  opacity: 100, flow: 100, hardness: 100, spacing: 50, angle: 0, roundness: 100, pressure: true,
}

function documentOf(version: 1 | 2, ...operations: Operation[]): SketchDocument {
  return { version, ...surface, operations }
}

function stroke(brush?: Stroke['brush']): Stroke {
  return { type: 'stroke', ...pen, samples: [center], ...(brush && { brush }) }
}

function withoutCanvas(): Drawing {
  return new Drawing({ getContext: () => null } as unknown as HTMLCanvasElement)
}

function canvasLog() {
  const dabs: { geometry: number[], alpha: number, canvas: number }[] = []
  const images: { source: number, target: number, values: number[], alpha: number, mode: string }[] = []
  const masks: number[][] = []
  const gradients: number[][] = []
  const rotations: number[] = []
  const translations: number[][] = []
  const canvases: { width: number; height: number }[] = []
  const ownerDocument = { createElement: makeCanvas }

  function makeCanvas() {
    const id = canvases.length
    const canvas = { id, width: 1200, height: 900, ownerDocument, getContext: () => context }
    canvases.push(canvas)
    const stack: { alpha: number, mode: string }[] = []
    const context = {
      canvas, globalAlpha: 1, globalCompositeOperation: 'source-over',
      save() { stack.push({ alpha: this.globalAlpha, mode: this.globalCompositeOperation }) },
      restore() {
        const state = stack.pop()
        if (!state) return
        this.globalAlpha = state.alpha
        this.globalCompositeOperation = state.mode
      },
      setTransform() {},
      resetTransform() {},
      beginPath() {},
      arc() {},
      ellipse(...geometry: number[]) { dabs.push({ geometry, alpha: this.globalAlpha, canvas: id }) },
      fill() {},
      fillRect() {},
      clearRect() {},
      translate(x: number, y: number) { translations.push([x, y]) },
      rotate(angle: number) { rotations.push(angle) },
      drawImage(source: { id: number }, ...values: number[]) {
        images.push({ source: source.id, target: id, values, alpha: this.globalAlpha, mode: this.globalCompositeOperation })
      },
      createRadialGradient(...values: number[]) {
        gradients.push(values)
        return { addColorStop() {} }
      },
      createImageData(width: number, height: number) { return { data: new Uint8ClampedArray(width * height * 4) } },
      putImageData(image: ImageData) { masks.push([...image.data]) },
    }
    return canvas
  }

  return { canvas: makeCanvas() as unknown as HTMLCanvasElement, dabs, images, masks, gradients, rotations, translations, canvases }
}

describe('studio brush documents', () => {
  test('chooses the document version from current history and snapshots the brush and imported tip', () => {
    const drawing = withoutCanvas()
    expect(drawing.begin(pen, center)).toBe(true)
    drawing.finish()
    expect(drawing.version).toBe(1)
    const tip = { width: 2, height: 1, alpha: 'gP8=' }
    const brush = { ...settings, tip }
    expect(drawing.begin({ ...pen, size: 0.7, brush }, center)).toBe(true)
    expect(drawing.version).toBe(2)
    const active = drawing.getDocument()
    expect(active.version).toBe(2)
    expect(active.operations[1]).toEqual({ ...stroke({ ...settings, tip: 0 }), size: 0.7 })
    active.tips![0].alpha = 'AAA='
    tip.alpha = 'AAA='
    brush.opacity = 42
    drawing.finish()
    expect(drawing.clear()).toBe(true)
    const saved = drawing.getDocument()
    expect(saved.operations[1]).toEqual({
      ...stroke({ ...settings, tip: 0 }), size: 0.7,
    })
    drawing.loadDocument(saved)
    saved.tips![0].width = 3
    expect(drawing.undo()).toBe(true)
    expect(drawing.getDocument().tips?.[0].width).toBe(2)
    expect(drawing.undo()).toBe(true)
    expect(drawing.getDocument()).toEqual({ ...documentOf(1, stroke()), paper: true })
  })

  test('rejects invalid settings, invalid alpha encodings and version mismatches atomically', () => {
    const drawing = withoutCanvas()
    const saved = documentOf(2, stroke(), { ...stroke(settings), size: 2000 })
    drawing.loadDocument(saved)
    const invalid = [
      documentOf(1, stroke(settings)), documentOf(2, stroke()),
      documentOf(2, { ...stroke(), size: 2000 }, stroke(settings)),
      ...[-1, 0.69, 2000.01, Infinity].map(size => documentOf(2, { ...stroke(settings), size })),
    ]
    for (const patch of [
      { opacity: 0 }, { flow: 101 }, { hardness: -1 }, { spacing: 501 }, { roundness: 0 },
      { angle: -180.1 }, { pressure: 1 }, { hardness: NaN },
      { tip: { width: 1, height: 1, alpha: '/x==' } },
      { tip: { width: 2, height: 1, alpha: 'AAAA' } },
      { tip: { width: 3, height: 1, alpha: 'AAA\n' } },
      { tip: { width: 257, height: 1, alpha: 'AA==' } },
    ]) {
      const brush = { ...settings, ...patch } as BrushSettings
      if (brush.tip) invalid.push({ ...saved, tips: [brush.tip] })
      else invalid.push(documentOf(2, stroke(brush as Stroke['brush'])))
      expect(drawing.begin({ ...pen, brush }, center)).toBe(false)
    }
    for (const tip of [0, -1, 1.2, Infinity]) invalid.push(documentOf(2, stroke({ ...settings, tip })))
    for (const value of invalid) {
      expect(() => drawing.loadDocument(value)).toThrow(TypeError)
      expect(drawing.getDocument()).toEqual(saved)
    }
  })

  test('bounds distinct tip data, lets existing masks be reused and recovers space on undo', () => {
    const suffix = '\xff'.repeat(256 * 256 - 1)
    const brushes = Array.from({ length: 65 }, (_, index) => ({
      ...settings, tip: { width: 256, height: 256, alpha: btoa(String.fromCharCode(index) + suffix) },
    }))
    const drawing = withoutCanvas()
    const tips = brushes.map(brush => brush.tip)
    const operations = brushes.map((_, tip) => stroke({ ...settings, tip }))
    drawing.loadDocument({ ...documentOf(2, ...operations.slice(0, -1)), tips: tips.slice(0, -1) })
    expect(() => drawing.loadDocument({ ...documentOf(2, ...operations), tips })).toThrow(RangeError)
    expect(drawing.begin({ ...pen, brush: brushes[64] }, center)).toBe(false)
    expect(drawing.begin({ ...pen, brush: brushes[0] }, center)).toBe(true)
    drawing.finish()
    const saved = drawing.getDocument()
    expect(saved.tips).toHaveLength(64)
    expect(saved.operations[64]).toMatchObject({ brush: { tip: 0 } })
    drawing.loadDocument(JSON.parse(JSON.stringify(saved)))
    expect(drawing.undo()).toBe(true)
    expect(drawing.undo()).toBe(true)
    expect(drawing.begin({ ...pen, brush: brushes[64] }, center)).toBe(true)
  })
})

describe('studio brush rendering', () => {
  test('amplifies tilt opacity above the brush setting up to fully opaque', () => {
    const alpha = (opacity: number, detail: BrushDetail, tilt: number) => {
      const { canvas, dabs, images } = canvasLog()
      const drawing = new Drawing(canvas)
      drawing.begin({ ...pen, brush: { ...settings, opacity, detail } }, center, { tilt, speed: 0, azimuth: 0 })
      drawing.finish()
      const dab = dabs.at(-1)!
      const composite = images.filter(image => image.target === 0 && image.source === dab.canvas).at(-1)!
      return dab.alpha * composite.alpha
    }
    expect(alpha(40, { opacityTiltMax: 150 }, 0)).toBeCloseTo(0.6)
    expect(alpha(40, { opacityTilt: 50, opacityTiltMax: 150 }, 1)).toBeCloseTo(0.2)
    expect(alpha(75, { opacityTiltMax: 200 }, 0)).toBe(1)
    expect(alpha(40, { opacityTiltMax: 150, ignoreTilt: true }, 0)).toBeCloseTo(0.4)
    expect(alpha(40, { opacityTilt: 50 }, 0)).toBeCloseTo(0.4)
  })

  test('repaints a stationary dab when only the amplified opacity tilt changes', () => {
    const { canvas, dabs } = canvasLog()
    const drawing = new Drawing(canvas)
    const brush = { ...settings, opacity: 40, detail: { opacityTiltMax: 150 } }
    drawing.begin({ ...pen, brush }, center, { tilt: 1, speed: 0, azimuth: 0 })
    expect(dabs.at(-1)?.alpha).toBeCloseTo(2 / 3)
    dabs.length = 0
    drawing.append(center, { tilt: 0, speed: 0, azimuth: 0 })
    expect(dabs).toHaveLength(1)
    expect(dabs[0].alpha).toBe(1)
  })

  test('keeps spacing across samples and replays identical pressure widths after live pressure becomes meaningful', () => {
    const { canvas, dabs } = canvasLog()
    const drawing = new Drawing(canvas)
    drawing.begin({ ...pen, brush: settings }, [0.25, 0.5, 0.25])
    drawing.append([0.255, 0.5, 0.75])
    dabs.length = 0
    drawing.append([0.267, 0.5, 0.75])
    drawing.append([0.275, 0.5, 0.75])
    drawing.finish()
    const live = dabs.map(dab => dab.geometry)
    expect(live.map(dab => dab[0])).toEqual([310, 320, 330])
    expect(live.map(dab => dab[2])).toEqual([12.5, 12.5, 12.5])
    dabs.length = 0
    drawing.loadDocument(drawing.getDocument())
    expect(dabs[0].geometry.slice(0, 4)).toEqual([300, 450, 7.5, 7.5])
    expect(dabs.slice(1).map(dab => dab.geometry)).toEqual(live)

    drawing.begin({ ...pen, brush: { ...settings, pressure: false } }, [0.25, 0.5, 0.1])
    drawing.append([0.275, 0.5, 0.9])
    expect(dabs.slice(-4).map(dab => dab.geometry[2])).toEqual([10, 10, 10, 10])
  })

  test('creates a soft stamp and preserves an imported tip’s alpha, aspect ratio and rotation', () => {
    const { canvas, gradients, images, masks, rotations } = canvasLog()
    const drawing = new Drawing(canvas)
    const brush = { ...settings, hardness: 25 }
    drawing.begin({ ...pen, brush }, center)
    drawing.finish()
    expect(gradients).toEqual([[128, 128, 32, 128, 128, 128]])
    const tip = { width: 2, height: 1, alpha: 'gP8=' }
    drawing.begin({ ...pen, brush: { ...settings, angle: 90, roundness: 50, tip } }, center)
    drawing.finish()
    expect(masks).toEqual([[0x12, 0x34, 0x56, 128, 0x12, 0x34, 0x56, 255]])
    expect(rotations).toEqual([Math.PI / 2])
    expect(images.at(-1)?.values).toEqual([-10, -2.5, 20, 5])
  })

  test('grows a dab with increasing stationary pressure without painting duplicate samples', () => {
    const { canvas, dabs } = canvasLog()
    const drawing = new Drawing(canvas)
    drawing.begin({ ...pen, brush: settings }, [0.5, 0.5, 0.25])
    dabs.length = 0
    drawing.append([0.5, 0.5, 0.75])
    drawing.append([0.5, 0.5, 0.75])
    expect(dabs.map(dab => dab.geometry[2])).toEqual([7.5, 12.5])
  })

  test('uses the same oriented ellipse in live drawing and replay for a basic tilted brush', () => {
    const { canvas, dabs, translations, rotations } = canvasLog()
    const drawing = new Drawing(canvas)
    const brush = { ...settings, opacity: 40, roundness: 50, angle: 30 }
    drawing.begin({ ...pen, brush }, center)
    drawing.finish()
    drawing.loadDocument(drawing.getDocument())
    expect(translations).toEqual([[600, 450], [600, 450]])
    expect(rotations).toEqual([Math.PI / 6, Math.PI / 6])
    expect(dabs.map(dab => dab.geometry)).toEqual([
      [0, 0, 10, 5, 0, 0, 2 * Math.PI],
      [0, 0, 10, 5, 0, 0, 2 * Math.PI],
    ])
  })

  test('applies flow to dabs and composites studio erasing at the stroke opacity', () => {
    const { canvas, images, dabs } = canvasLog()
    const drawing = new Drawing(canvas)
    drawing.begin(pen, center)
    drawing.finish()
    drawing.begin({ ...pen, tool: 'eraser', brush: { ...settings, opacity: 40, flow: 25 } }, center)
    drawing.append([0.55, 0.5, 0.5])
    drawing.finish()
    expect(dabs.every(dab => dab.canvas === 1 && dab.alpha === 0.25)).toBe(true)
    expect(images.map(({ source, target, alpha, mode }) => [source, target, alpha, mode])).toEqual([
      [0, 2, 1, 'source-over'], [2, 0, 1, 'source-over'], [1, 0, 0.4, 'destination-out'],
      [2, 0, 1, 'source-over'], [1, 0, 0.4, 'destination-out'],
    ])
  })
})

test('the compositor allocates sibling surfaces only for visible ink and releases them on hide', () => {
  const { canvas, canvases, images } = canvasLog()
  const drawing = new Drawing(canvas)
  drawing.editLayer({ id: 1, action: 'set', key: 'opacity', value: 50 })
  expect(canvases).toHaveLength(2)
  drawing.begin(pen, center)
  drawing.finish()
  images.length = 0

  drawing.editLayer({ id: 1, action: 'add' })
  expect(canvases).toHaveLength(3)
  expect(images.filter(image => image.target === 0).map(image => image.source)).toEqual([2, 1])
  images.length = 0

  drawing.editLayer({ id: 1, action: 'set', key: 'visible', value: false })
  expect(canvases[2]).toMatchObject({ width: 0, height: 0 })
  expect(images.filter(image => image.target === 0).map(image => image.source)).toEqual([1])
})
