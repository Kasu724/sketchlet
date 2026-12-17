import { expect, test, vi } from 'vitest'
import { surface, type BrushDetail, type BrushTip, type Sample, type Stroke } from '../src/contract.js'
import { maxCurvePoints } from '../src/core/curves.js'
import { Drawing } from '../src/core/drawing.js'
import { Input } from '../src/core/input.js'
import { readDocument } from '../src/core/model.js'

const solid = { opacity: 100, flow: 100, hardness: 100, spacing: 10, roundness: 100, angle: 0, pressure: false }
const pen = { tool: 'pen' as const, size: 20, color: '#202532' }
const center: Sample = [0.5, 0.5, 0.5]

function stroke(brush: Stroke['brush'] = solid): Stroke {
  return { type: 'stroke', ...pen, brush, samples: [center] }
}

class FrameView extends EventTarget {
  readonly callbacks = new Map<number, FrameRequestCallback>()
  #id = 0

  requestAnimationFrame(callback: FrameRequestCallback): number {
    const id = ++this.#id
    this.callbacks.set(id, callback)
    return id
  }

  cancelAnimationFrame(id: number): void {
    this.callbacks.delete(id)
  }

  frame(time: number): void {
    const callbacks = [...this.callbacks.values()]
    this.callbacks.clear()
    for (const callback of callbacks) callback(time)
  }
}

function canvas(defaultView: FrameView | null = null) {
  return Object.assign(new EventTarget(), {
    ...surface,
    ownerDocument: { defaultView },
    getContext: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, ...surface }),
    setPointerCapture() {},
    hasPointerCapture: () => false,
    focus() {},
  }) as unknown as HTMLCanvasElement
}

function pointer(type: string, options: Partial<PointerEvent> = {}, timeStamp = 0): PointerEvent {
  const event = Object.assign(new Event(type, { cancelable: true }), {
    pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: 0, clientY: 0, pointerType: 'pen', pressure: 0.5,
  }, options)
  Object.defineProperty(event, 'timeStamp', { value: timeStamp })
  return event as PointerEvent
}

function firstStroke(drawing: Drawing): Stroke {
  const entry = drawing.getDocument().operations[0]
  if (entry?.type !== 'stroke') throw new Error('Expected a stroke')
  return entry
}

test.each([
  null, [], { badKey: 1 }, { opacityTilt: '50' }, { opacitySpeed: NaN }, { sizeTilt: undefined },
  { pressureCurve: [0, 25, 50, 75] }, { pressureCurve: [0, 25, undefined, 75, 100] }, { pressureCurve: [0, 25, 50, 75, 101] },
  { opacityPressureCurve: [0, 25] }, { densityTiltCurve: [0, 25, 50, 75, Infinity] }, { thicknessPressureCurve: 'linear' },
  { sizeTiltMax: 201 }, { sizeTiltMax: 50 }, { opacityTiltMax: 99 }, { opacityTiltMax: 201 }, { densitySpeed: 101 },
  { spray: 1 }, { blend: 'invalid' }, { repeat: 'shuffle' }, { continuous: 1 }, { particles: 2.5 }, { textureScale: 9 }, { angleRandom: 181 },
  { particleAngle: -1 }, { textureBrightness: -101 }, { dualAngle: 181 }, { dualFlow: 0 }, { edge: 21 }, { areaScale: -11 },
])('rejects an invalid sparse brush setting %j', (detail) => {
  const entry = { ...stroke(), brush: { ...solid, detail } }
  expect(() => readDocument({ version: 5, ...surface, operations: [entry] })).toThrow('Invalid Sketchlet stroke')
})

test.each([
  { points: [0, 20, 100] }, { points: [0, 10, 20, 80, 70, 40, 100] },
  { points: [1, 10, 100, 80] }, { points: [0, 20, 99, 80] }, { points: [0, -1, 100, 80] },
  { points: [0, 10, 50, -Infinity, 100, 80] }, { points: [0, 10, NaN, 90, 100, 80] },
  { points: [0, 10, 50, 101, 100, 80] }, { points: [0, 10, 0, 90, 100, 80] },
  { points: [0, 10, 70, 90, 60, 80, 100, 50] }, { points: [0, 10, 100, 90, 100, 80] },
  { points: [0, 10, ...Array(2), 100, 80] },
  { points: Array.from({ length: maxCurvePoints + 1 }, (_, i) => [100 * i / maxCurvePoints, 50]).flat() },
])('rejects invalid smooth points on both load and stroke start: $points', ({ points }) => {
  const drawing = new Drawing(canvas())
  const brush = { ...solid, detail: { pressureCurve: points } }
  const saved = drawing.getDocument()
  expect(() => drawing.loadDocument({ version: 5, ...surface, operations: [stroke(brush)] }))
    .toThrow('Invalid Sketchlet stroke')
  expect(drawing.begin({ ...pen, brush }, center)).toBe(false)
  expect(drawing.getDocument()).toEqual(saved)
})

test('versions advanced strokes without changing the earlier document formats', () => {
  const drawing = new Drawing(canvas())
  const strokeV3: Stroke = { ...stroke(), samples: [center, [0, 0, 0.5], [1, 0, 0.5]], fill: true }
  const area = { type: 'fill' as const, color: '#102030', opacity: 100, runs: [0, 1, 255] }
  const advanced = stroke({ ...solid, detail: {}, seed: 0 })
  const version4 = { version: 4, ...surface, operations: [stroke(), strokeV3, area] }
  const version5 = { ...version4, version: 5, operations: [...version4.operations, advanced, { type: 'clear' }] }
  drawing.loadDocument(version5)
  expect(drawing.getDocument()).toEqual(version5)
  expect(drawing.empty).toBe(true)
  expect(drawing.undo()).toBe(true)
  expect(drawing.version).toBe(5)
  drawing.undo()
  expect(drawing.getDocument()).toEqual(version4)
  drawing.undo()
  expect(drawing.version).toBe(3)
  drawing.undo()
  expect(drawing.version).toBe(2)
  drawing.undo()
  expect(drawing.version).toBe(1)
  expect(() => drawing.loadDocument({ ...version4, version: 5 })).toThrow('requires an advanced brush stroke')
  expect(() => drawing.loadDocument({ ...version5, version: 4 })).toThrow('require a Sketchlet version 5 document')
})

test('checks motion and seed bounds and permits either as a version 5 feature', () => {
  const doc = (entry: unknown) => ({ version: 5, ...surface, operations: [entry] })
  expect(readDocument(doc({ ...stroke(), brush: { ...solid, seed: 0 } })).advancedCount).toBe(1)
  expect(readDocument(doc({ ...stroke(), motion: [1, 0, -180] })).advancedCount).toBe(1)
  for (const seed of [-1, 1.5, 2 ** 32, Infinity]) {
    expect(() => readDocument(doc({ ...stroke(), brush: { ...solid, seed } }))).toThrow('Invalid Sketchlet stroke')
  }
  for (const motion of [[], [1, 1], [1, 1, 0, 0, 0, 0], [1, Infinity, 0], [-0.1, 0, 0], [0, 1, 181], [0, 0, '0']]) {
    expect(() => readDocument(doc({ ...stroke(), motion }))).toThrow('Invalid Sketchlet stroke motion')
  }
})

test('snapshots an independent seed, pressure curve, tip table and motion after the sample buffer grows', () => {
  const drawing = new Drawing(canvas())
  const tip = { width: 1, height: 1, alpha: '/w==' }
  const textureTip = { width: 2, height: 1, alpha: 'AP8=' }
  const detail = { pressureCurve: [0, 20, 50, 80, 100], opacityTilt: 30 }
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.75)
  const started = drawing.begin({ ...pen, brush: { ...solid, detail, tip, textureTip, dualTip: tip } }, center,
    { tilt: 0.5, speed: 0, azimuth: -180 })
  random.mockRestore()
  expect(started).toBe(true)
  expect(drawing.version).toBe(5)
  tip.alpha = 'AA=='
  detail.pressureCurve[2] = 44
  const active = firstStroke(drawing)
  expect(active.brush).toEqual({
    ...solid, detail: { ...detail, pressureCurve: [0, 20, 50, 80, 100] }, seed: 3 * 2 ** 30,
    tip: 0, textureTip: 1, dualTip: 0,
  })
  expect(active.motion).toEqual([0.5, 0, -180])
  for (let i = 1; i < 20; i++) drawing.append([i / 20, 0.5, 0.5], { tilt: 1, speed: 0.25, azimuth: i })
  drawing.finish()
  const saved = drawing.getDocument()
  const committed = firstStroke(drawing)
  expect(saved.tips).toEqual([{ width: 1, height: 1, alpha: '/w==' }, textureTip])
  expect(committed.motion).toHaveLength(60)
  expect(committed.motion?.slice(-3)).toEqual([1, 0.25, 19])
  expect(committed.brush?.seed).toBe(active.brush?.seed)
  drawing.loadDocument(saved)
  expect(drawing.getDocument()).toEqual(saved)
  saved.tips![0].alpha = 'AA=='
  const source = saved.operations[0] as Stroke
  source.brush!.detail!.pressureCurve![1] = 30
  source.motion![0] = 0.75
  expect(drawing.getDocument().tips?.[0].alpha).toBe('/w==')
  expect(firstStroke(drawing)).toEqual(committed)
  expect(() => drawing.loadDocument({ ...saved, tips: [] })).toThrow('Invalid Sketchlet stroke')
})

test('retains shared pressure curves on older v5 strokes and independent linear ink on new strokes', () => {
  const curve = [0, 12, 35, 60, 100]
  const brush = { ...solid, detail: { pressureCurve: curve, opacityPressure: 80, densityPressure: 50 } }
  const drawing = new Drawing(canvas())
  drawing.loadDocument({ version: 5, ...surface, operations: [stroke(brush)] })
  expect(firstStroke(drawing).brush?.detail).toMatchObject({ opacityPressureCurve: curve, densityPressureCurve: curve })
  drawing.undo()
  drawing.begin({ ...pen, brush }, center)
  drawing.finish()
  const saved = drawing.getDocument()
  drawing.loadDocument(saved)
  const linear = [0, 25, 50, 75, 100]
  expect(firstStroke(drawing).brush?.detail).toMatchObject({
    pressureCurve: curve, opacityPressureCurve: linear, densityPressureCurve: linear,
  })
})

test('round trips independent smooth curves, including two endpoints and the maximum point count', () => {
  const detail = {
    minSize: 20, pressureCurve: [0, 10, 18.75, 82, 100, 75],
    sizeTilt: 50, sizeTiltCurve: [0, 90, 100, 30],
    opacityPressure: 90, opacityPressureCurve: [0, 5, 75.5, 90, 100, 100],
    opacityTilt: 60, opacityTiltCurve: [0, 10, 23, 20, 53.25, 45, 100, 80],
    densityPressure: 70, densityPressureCurve: [0, 50, 44, 100, 100, 90],
    densityTilt: 80, densityTiltCurve: [0, 10, 23, 40, 53.25, 50, 100, 70],
    thicknessPressure: 40,
    thicknessPressureCurve: Array.from({ length: maxCurvePoints }, (_, i) => [100 * i / (maxCurvePoints - 1), i % 100]).flat(),
  }
  const expected = structuredClone(detail)
  const drawing = new Drawing(canvas())
  const brush = { ...solid, pressure: true, detail, seed: 9 }
  expect(drawing.begin({ ...pen, brush }, center, { tilt: 0.2, speed: 0.1, azimuth: 0 })).toBe(true)
  detail.pressureCurve[2] = 85
  detail.sizeTiltCurve[3] = 80
  drawing.finish()
  const saved = drawing.getDocument()
  expect(firstStroke(drawing).brush?.detail).toEqual(expected)
  drawing.loadDocument(JSON.parse(JSON.stringify(saved)))
  expect(drawing.getDocument()).toEqual(saved)
  const snapshot = saved.operations[0] as Stroke
  snapshot.brush!.detail!.densityTiltCurve![3] = 1
  snapshot.brush!.detail!.thicknessPressureCurve![3] = 1
  expect(firstStroke(drawing).brush?.detail).toEqual(expected)
})

test('leaves omitted ink curves independent when loading a smooth size curve', () => {
  const drawing = new Drawing(canvas())
  const brush = { ...solid, detail: { pressureCurve: [0, 70, 40, 10, 100, 100], opacityPressure: 80, densityPressure: 50 } }
  const saved = { version: 5, ...surface, operations: [stroke(brush)] }
  drawing.loadDocument(saved)
  expect(drawing.getDocument()).toEqual(saved)
})

test('rolls back tip budget reservations across failed starts and frees all masks on undo', () => {
  const drawing = new Drawing(canvas())
  const mask = (n: number): BrushTip => ({ width: 256, height: 256, alpha: btoa(String.fromCharCode(n) + '\0'.repeat(65535)) })
  const tips = Array.from({ length: 65 }, (_, index) => mask(index))
  const operations = Array.from({ length: 21 }, (_, index) => stroke({
    ...solid, tip: index * 3, textureTip: index * 3 + 1, extraTips: [index * 3 + 2],
  }))
  drawing.loadDocument({ version: 5, ...surface, operations, tips: tips.slice(0, 63) })
  const overflowing = { ...pen, brush: { ...solid, tip: tips[63], extraTips: [tips[63], tips[64]] } }
  expect(drawing.begin(overflowing, center)).toBe(false)
  expect(drawing.begin({ ...pen, brush: { ...solid, dualTip: tips[64] } }, center)).toBe(true)
  drawing.finish()
  drawing.undo()
  drawing.undo()
  expect(drawing.begin(overflowing, center)).toBe(true)
})

test('tip reuse distinguishes masks with the same bytes but different dimensions', () => {
  const drawing = new Drawing(canvas())
  const wide = { width: 2, height: 1, alpha: '/wA=' }
  const tall = { width: 1, height: 2, alpha: wide.alpha }
  const brush = { ...solid, tip: wide, extraTips: [tall, { ...wide }] }
  expect(drawing.begin({ ...pen, brush }, center)).toBe(true)
  drawing.finish()
  drawing.loadDocument(drawing.getDocument())
  expect(drawing.getDocument().tips).toEqual([wide, tall])
  expect(firstStroke(drawing).brush).toMatchObject({ tip: 0, extraTips: [1, 0] })
})

test('validates ordered extra tips and shares their mask indices across brush roles', () => {
  const drawing = new Drawing(canvas())
  const primary = { width: 1, height: 1, alpha: '/w==' }
  const second = { width: 1, height: 1, alpha: 'gA==' }
  const extraTips = [second, primary, second]
  const brush = { ...solid, tip: primary, textureTip: second, dualTip: second, extraTips }
  expect(drawing.begin({ ...pen, brush }, center)).toBe(true)
  drawing.finish()
  extraTips.reverse().push(primary)
  second.alpha = 'AA=='
  const saved = drawing.getDocument()
  expect(saved.version).toBe(5)
  expect(saved.tips).toEqual([primary, { width: 1, height: 1, alpha: 'gA==' }])
  expect(firstStroke(drawing).brush).toMatchObject({ tip: 0, textureTip: 1, dualTip: 1, extraTips: [1, 0, 1] })
  drawing.loadDocument(saved)
  expect(drawing.getDocument()).toEqual(saved)
  drawing.undo()
  expect(drawing.getDocument()).toEqual({ version: 1, ...surface, paper: true, operations: [] })

  const load = (extra: number[], tip?: number, version = 5) => drawing.loadDocument({
    version, ...surface, tips: saved.tips, operations: [stroke({ ...solid, tip, extraTips: extra })],
  })
  expect(() => load([1])).toThrow('Invalid Sketchlet stroke')
  for (const invalid of [[], [2], [0.5], Array(16).fill(0)]) {
    expect(() => load(invalid, 0)).toThrow('Invalid Sketchlet stroke')
  }
  expect(() => load([1], 0, 2)).toThrow('require a Sketchlet version 5 document')
  expect(() => load(Array(15).fill(0), 0)).not.toThrow()
})

test('keeps coalesced orientation and pressure for opacity and density with brush size pressure off', () => {
  const element = canvas()
  const drawing = new Drawing(element)
  const brush = { ...pen, brush: { ...solid, detail: { angleMode: 'pen' as const, opacityPressure: 100, densityPressure: 50 } } }
  const input = new Input(element, drawing, () => brush, () => {})
  input.connect()
  element.dispatchEvent(pointer('pointerdown', { tiltX: 0, tiltY: 45, pressure: 0.1 }))
  const coalesced = pointer('pointermove', { clientX: 20, altitudeAngle: Math.PI / 4, azimuthAngle: Math.PI * 1.5, pressure: 0.8 }, 40)
  element.dispatchEvent(pointer('pointermove', { getCoalescedEvents: () => [coalesced] }, 40))
  element.dispatchEvent(pointer('pointerup', { clientX: 30, pressure: 0 }, 60))
  const entry = firstStroke(drawing)
  expect(entry.motion).toEqual([0.5, 0, 90, 0.5, 0.25, -90, 0.5, 0.25, -90])
  expect(entry.samples.map(point => point[2])).toEqual([Math.fround(0.1), Math.fround(0.8), Math.fround(0.8)])
  expect(readDocument(drawing.getDocument()).operations[0]).toMatchObject({ pressureSensitive: true })
})

test('mouse motion uses steady pen orientation while supplying brush speed', () => {
  const element = canvas()
  const drawing = new Drawing(element)
  const brush = { ...pen, brush: { ...solid, detail: { sizeSpeed: 50, sizeTilt: 20 } } }
  const input = new Input(element, drawing, () => brush, () => {})
  input.connect()
  element.dispatchEvent(pointer('pointerdown', { pointerType: 'mouse', tiltX: 80, pressure: 0.1 }))
  element.dispatchEvent(pointer('pointermove', { pointerType: 'mouse', clientX: 100, tiltX: 60 }, 50))
  element.dispatchEvent(pointer('pointerup', { pointerType: 'mouse', clientX: 100 }, 55))
  expect(firstStroke(drawing).motion).toEqual([0, 0, 0, 0, 1, 0])
  expect(firstStroke(drawing).brush?.detail?.ignoreTilt).toBe(true)
  expect(brush.brush.detail).not.toHaveProperty('ignoreTilt')
  expect(firstStroke(drawing).samples.map(point => point[2])).toEqual([0.5, 0.5])
})

test.each([
  { densityTilt: 80, densityTiltCurve: [0, 10, 30, 50, 100] },
  { densitySpeed: 40 },
  { sizeTiltMax: 150, sizeTiltCurve: [0, 15, 30, 90, 100] },
  { opacityTiltMax: 150, opacityTiltCurve: [0, 15, 30, 90, 100] },
] as BrushDetail[])('records pen motion when only %j requires it', (detail) => {
  const element = canvas()
  const drawing = new Drawing(element)
  const input = new Input(element, drawing, () => ({ ...pen, brush: { ...solid, detail } }), () => {})
  input.connect()
  element.dispatchEvent(pointer('pointerdown', { tiltX: 0, tiltY: 0 }))
  element.dispatchEvent(pointer('pointermove', { clientX: 40, tiltX: 45, tiltY: 0 }, 40))
  element.dispatchEvent(pointer('pointerup', { clientX: 40 }, 50))
  expect(firstStroke(drawing).motion).toEqual([0, 0, 0, 0.5, 0.5, 0])
  expect(readDocument(drawing.getDocument()).operations[0]).toMatchObject({ brush: { detail } })
})

test('ignores amplified opacity tilt for non-pen input without changing the preset', () => {
  const element = canvas()
  const drawing = new Drawing(element)
  const detail = { opacityTiltMax: 150 }
  const input = new Input(element, drawing, () => ({ ...pen, brush: { ...solid, detail } }), () => {})
  input.connect()
  element.dispatchEvent(pointer('pointerdown', { pointerType: 'touch' }))
  element.dispatchEvent(pointer('pointerup', { pointerType: 'touch' }, 50))
  expect(firstStroke(drawing).brush?.detail).toEqual({ ...detail, ignoreTilt: true })
  expect(detail).not.toHaveProperty('ignoreTilt')
})

test('records varying pen pressure for thickness when brush size pressure is off', () => {
  const element = canvas()
  const drawing = new Drawing(element)
  const detail = { thicknessPressure: 50, thicknessPressureCurve: [0, 0, 20, 90, 100] }
  const input = new Input(element, drawing, () => ({ ...pen, brush: { ...solid, detail } }), () => {})
  input.connect()
  element.dispatchEvent(pointer('pointerdown', { pressure: 0.25 }))
  element.dispatchEvent(pointer('pointermove', { clientX: 40, pressure: 0.75 }, 40))
  element.dispatchEvent(pointer('pointerup', { clientX: 40 }, 50))
  expect(firstStroke(drawing).samples.map(point => point[2])).toEqual([0.25, 0.75])
  expect(readDocument(drawing.getDocument()).operations[0]).toMatchObject({ pressureSensitive: true, brush: { detail } })
})

test('post-correction changes interior geometry once and keeps endpoints and dynamics intact', () => {
  const drawing = new Drawing(canvas())
  const brush = { ...pen, brush: { ...solid, seed: 0, detail: { postCorrection: 100, sizeTilt: 50 } } }
  drawing.begin(brush, [0, 0, 0.25], { tilt: 0, speed: 0, azimuth: 0 })
  drawing.append([0.5, 0.5, 0.5], { tilt: 0.5, speed: 1, azimuth: 45 })
  drawing.append([1, 0, 0.75], { tilt: 1, speed: 1, azimuth: 90 })
  const before = firstStroke(drawing)
  drawing.finish()
  const after = firstStroke(drawing)
  expect(after.samples).toEqual([[0, 0, 0.25], [0.5, 0.125, 0.5], [1, 0, 0.75]])
  expect(after.motion).toEqual(before.motion)
  drawing.loadDocument(drawing.getDocument())
  expect(firstStroke(drawing)).toEqual(after)
})

test('stabilization anchors sharp turns and adjusts to speed while keeping the exact endpoint', () => {
  const draw = (detail: BrushDetail) => {
    const element = canvas()
    const drawing = new Drawing(element)
    const brush = { ...pen, brush: { ...solid, detail } }
    const input = new Input(element, drawing, () => brush, () => {}, undefined, undefined, () => 100)
    input.connect()
    element.dispatchEvent(pointer('pointerdown', { pointerType: 'mouse' }))
    element.dispatchEvent(pointer('pointermove', { pointerType: 'mouse', clientX: 12 }, 2))
    element.dispatchEvent(pointer('pointermove', { pointerType: 'mouse', clientX: 12, clientY: 9 }, 50))
    element.dispatchEvent(pointer('pointerup', { pointerType: 'mouse', clientX: 12, clientY: 9 }, 55))
    return firstStroke(drawing).samples
  }
  const steady = draw({ stabilizationMode: 'steady' })
  const responsive = draw({ stabilizationMode: 'responsive' })
  const adjusted = draw({ stabilizationMode: 'steady', adjustSpeed: true })
  const sharp = draw({ stabilizationMode: 'steady', sharp: true })
  expect(steady[1][0]).toBeLessThan(responsive[1][0])
  expect(adjusted[1][0]).toBeGreaterThan(steady[1][0])
  expect(sharp[2]).toEqual([Math.fround(0.01), 0, 0.5])
  for (const samples of [steady, responsive, adjusted, sharp]) {
    expect(samples.at(-1)).toEqual([Math.fround(0.01), Math.fround(0.01), 0.5])
  }
})

function spraySetup(view: FrameView | null, continuous = true) {
  const element = canvas(view)
  const drawing = new Drawing(element)
  const brush = { ...pen, brush: { ...solid, detail: { continuous, sizeSpeed: 50 } } }
  const changed = vi.fn()
  const input = new Input(element, drawing, () => brush, changed)
  input.connect()
  element.dispatchEvent(pointer('pointerdown', { pointerType: 'mouse' }))
  return { drawing, input, changed, element }
}

test('continuous spray records replayable stationary dabs at most every 50 ms and pauses for movement', () => {
  const view = new FrameView()
  const { drawing, input, element } = spraySetup(view)
  view.frame(0)
  view.frame(49)
  expect(firstStroke(drawing).samples).toHaveLength(1)
  view.frame(50)
  expect(firstStroke(drawing).samples).toEqual([[0, 0, 0.5], [0, 0, 0.5]])
  for (const time of [60, 80, 100, 120]) {
    element.dispatchEvent(pointer('pointermove', { pointerType: 'mouse', clientX: time }, time))
    view.frame(time)
  }
  expect(firstStroke(drawing).samples).toHaveLength(6)
  view.frame(170)
  const sprayed = firstStroke(drawing)
  expect(sprayed.samples).toHaveLength(7)
  expect(sprayed.samples.at(-1)).toEqual(sprayed.samples.at(-2))
  expect(sprayed.motion?.slice(-3)).toEqual([0, 0, 0])
  view.frame(1000)
  expect(firstStroke(drawing).samples).toHaveLength(8)
  input.finish()
  const document = drawing.getDocument()
  drawing.loadDocument(document)
  expect(drawing.getDocument()).toEqual(document)
})

test.each(['pointerup', 'pointercancel', 'lostpointercapture', 'finish', 'discard', 'disconnect'] as const)(
  'continuous spray releases its pending frame on %s', action => {
    const view = new FrameView()
    const { drawing, input, changed, element } = spraySetup(view)
    view.frame(0)
    view.frame(50)
    expect(view.callbacks.size).toBe(1)
    if (action === 'finish' || action === 'discard' || action === 'disconnect') input[action]()
    else element.dispatchEvent(pointer(action))
    expect(view.callbacks.size).toBe(0)
    view.frame(500)
    expect(firstStroke(drawing).samples).toHaveLength(2)
    expect(changed).toHaveBeenCalledTimes(action === 'discard' ? 0 : 1)
  },
)

test('the stationary scheduler skips non-continuous strokes or views without animation frames', () => {
  const view = new FrameView()
  const regular = spraySetup(view, false)
  expect(view.callbacks.size).toBe(0)
  expect(firstStroke(regular.drawing).samples).toHaveLength(1)
  const fallback = spraySetup(null)
  fallback.element.dispatchEvent(pointer('pointerup', { pointerType: 'mouse' }))
  expect(firstStroke(fallback.drawing).samples).toHaveLength(1)
  expect(fallback.changed).toHaveBeenCalledOnce()
})
