import { expect, test, vi } from 'vitest'
import type { Sample, Tool } from '../src/contract.js'
import { Input } from '../src/core/input.js'

class View extends EventTarget {
  devicePixelRatio = 1
  queries: EventTarget[] = []
  observers: { trigger: () => void; observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = []

  matchMedia = vi.fn((_query: string) => {
    const query = new EventTarget()
    this.queries.push(query)
    return query
  })

  readonly ResizeObserver

  constructor() {
    super()
    const observers = this.observers
    this.ResizeObserver = class {
      observe = vi.fn()
      disconnect = vi.fn()

      constructor(trigger: () => void) {
        observers.push({ trigger, observe: this.observe, disconnect: this.disconnect })
      }
    }
  }
}

class Canvas extends EventTarget {
  width = 300
  height = 150
  bounds = { left: 10, top: 20, width: 600, height: 450 }
  ownerDocument = { defaultView: new View() }
  captured?: number
  focus = vi.fn()

  getBoundingClientRect = () => this.bounds
  setPointerCapture = vi.fn((id: number) => { this.captured = id })
  hasPointerCapture = (id: number) => this.captured === id
  releasePointerCapture = vi.fn((id: number) => {
    this.captured = undefined
    this.pointer('lostpointercapture', { pointerId: id })
  })

  pointer(type: string, options: Partial<PointerEvent> = {}): PointerEvent {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      pointerId: 1, isPrimary: true, button: 0, buttons: 1, pointerType: 'mouse', clientX: 10, clientY: 20, pressure: 0.5,
    }, options) as PointerEvent
    this.dispatchEvent(event)
    return event
  }
}

function setup(tool: Tool = 'pen', stabilization = 0) {
  const canvas = new Canvas()
  const drawing = {
    resize: vi.fn((width: number, height: number) => {
      canvas.width = width
      canvas.height = height
    }),
    begin: vi.fn<(_: { tool: Tool; size: number; color: string }, sample: Sample) => boolean>(() => true),
    append: vi.fn<(_: Sample) => void>(),
    finish: vi.fn(() => true),
  }
  const brush = vi.fn<() => { tool: Tool; size: number; color: string } | null>(() => ({ tool, size: 6, color: '#202532' }))
  const changed = vi.fn()
  const input = new Input(canvas as unknown as HTMLCanvasElement, drawing, brush, changed, undefined, undefined, () => stabilization)
  return { canvas, drawing, brush, changed, input, view: canvas.ownerDocument.defaultView }
}

test('accepts only the primary drawing contact and focuses an accepted tap', () => {
  const { input, canvas, drawing, brush, changed } = setup()
  input.connect()

  canvas.pointer('pointerdown', { button: 2 })
  canvas.pointer('pointerdown', { isPrimary: false })
  brush.mockReturnValueOnce(null)
  expect(canvas.pointer('pointerdown').defaultPrevented).toBe(false)
  expect(drawing.begin).not.toHaveBeenCalled()
  expect(canvas.focus).not.toHaveBeenCalled()

  expect(canvas.pointer('pointerdown').defaultPrevented).toBe(true)
  expect(canvas.focus).toHaveBeenCalledWith({ preventScroll: true })
  expect(canvas.setPointerCapture).toHaveBeenCalledWith(1)
  expect(drawing.begin).toHaveBeenCalledWith(brush(), [0, 0, 0.5])

  canvas.pointer('pointerdown', { pointerId: 2, pointerType: 'pen' })
  canvas.pointer('pointermove', { pointerId: 2, clientX: 100 })
  canvas.pointer('pointerup', { pointerId: 2 })
  expect(drawing.begin).toHaveBeenCalledTimes(1)
  expect(drawing.append).not.toHaveBeenCalled()
  expect(drawing.finish).not.toHaveBeenCalled()

  canvas.pointer('pointerup')
  expect(drawing.append).not.toHaveBeenCalled()
  expect(drawing.finish).toHaveBeenCalledTimes(1)
  expect(canvas.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(1)
  expect(changed).toHaveBeenCalledTimes(1)
})

test.each([
  { width: 600, height: 600, x: 310, y: 95, expected: [0.5, 0, 0.5] },
  { width: 800, height: 300, x: 210, y: 170, expected: [0, 0.5, 0.5] },
])('maps centered letterboxing for a $width by $height canvas and clamps captured movement', ({ width, height, x, y, expected }) => {
  const { input, canvas, drawing, changed } = setup()
  canvas.bounds = { ...canvas.bounds, width, height }
  input.connect()
  canvas.pointer('pointerdown', { clientX: x, clientY: y })
  expect(drawing.begin.mock.calls[0][1]).toEqual(expected)

  canvas.pointer('pointerleave')
  canvas.pointer('pointermove', { clientX: NaN, clientY: 200 })
  canvas.pointer('pointermove', { clientX: -100, clientY: 2000 })
  expect(drawing.append).toHaveBeenCalledExactlyOnceWith([0, 1, 0.5])

  canvas.pointer('pointerup', { clientX: 1000, clientY: -100 })
  expect(drawing.append).toHaveBeenLastCalledWith([1, 0, 0.5])
  expect(changed).toHaveBeenCalledTimes(1)
})

test('uses coalesced pen samples and preserves the last pressure on release', () => {
  const { input, canvas, drawing, changed } = setup()
  input.connect()
  canvas.pointer('pointerdown', { pointerType: 'pen', pressure: 0.2 })
  expect(drawing.begin.mock.calls[0][1]).toEqual([0, 0, 0.2])
  const getCoalescedEvents = vi.fn(() => [
    { clientX: 160, clientY: 20, pressure: 0.3 },
    { clientX: 310, clientY: 245, pressure: 2 },
  ] as PointerEvent[])
  canvas.pointer('pointermove', { pointerType: 'pen', clientX: 310, clientY: 245, getCoalescedEvents })
  canvas.pointer('pointermove', { pointerType: 'pen', clientX: 460, clientY: 245, pressure: NaN, getCoalescedEvents: () => [] })
  canvas.pointer('pointermove', { pointerType: 'pen', clientX: 460, clientY: 245, pressure: 0.7 })
  expect(changed).not.toHaveBeenCalled()

  canvas.pointer('pointerup', { pointerType: 'pen', clientX: 610, clientY: 470, pressure: 0 })
  expect(getCoalescedEvents).toHaveBeenCalledTimes(1)
  expect(drawing.append.mock.calls.map(([sample]) => sample)).toEqual([
    [0.25, 0, 0.3], [0.5, 0.5, 1], [0.75, 0.5, 0.5], [0.75, 0.5, 0.7], [1, 1, 0.7],
  ])
  expect(changed).toHaveBeenCalledTimes(1)
})

test.each([
  { tool: 'pen', pointerType: 'mouse' },
  { tool: 'pen', pointerType: 'touch' },
  { tool: 'eraser', pointerType: 'pen' },
] as const)('keeps $pointerType input with the $tool at steady pressure', ({ tool, pointerType }) => {
  const { input, canvas, drawing } = setup(tool)
  input.connect()
  canvas.pointer('pointerdown', { pointerType, pressure: 0.05 })
  canvas.pointer('pointermove', { pointerType, clientX: 310, pressure: 0.9 })
  expect(drawing.begin.mock.calls[0][1]).toEqual([0, 0, 0.5])
  expect(drawing.append).toHaveBeenCalledExactlyOnceWith([0.5, 0, 0.5])
})

test.each(['pointercancel', 'lostpointercapture'])('commits the received samples once on %s', (type) => {
  const { input, canvas, drawing, changed } = setup()
  input.connect()
  canvas.pointer('pointerdown')
  canvas.pointer('pointermove', { clientX: 310 })
  canvas.pointer(type, { clientX: 600 })
  canvas.pointer('pointerup')
  expect(drawing.append).toHaveBeenCalledExactlyOnceWith([0.5, 0, 0.5])
  expect(drawing.finish).toHaveBeenCalledTimes(1)
  expect(changed).toHaveBeenCalledTimes(1)
})

test('releases a discarded pointer and only reports a committed finish', () => {
  const { input, canvas, drawing, changed } = setup()
  input.connect()
  canvas.pointer('pointerdown')
  input.discard()
  canvas.pointer('pointerup')
  expect(canvas.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(1)
  expect(drawing.finish).not.toHaveBeenCalled()
  expect(changed).not.toHaveBeenCalled()

  canvas.pointer('pointerdown')
  drawing.finish.mockReturnValueOnce(false)
  input.finish()
  expect(drawing.finish).toHaveBeenCalledTimes(1)
  expect(changed).not.toHaveBeenCalled()
})

test('finishes when capture is unavailable and the pointer leaves', () => {
  const { input, canvas, drawing, changed } = setup()
  canvas.setPointerCapture.mockImplementationOnce(() => { throw new Error('No active pointer') })
  input.connect()
  canvas.pointer('pointerdown')
  canvas.pointer('pointerleave')
  expect(drawing.finish).toHaveBeenCalledTimes(1)
  expect(changed).toHaveBeenCalledTimes(1)
})

test('caps backing dimensions, responds to DPR changes, and cleans up on reattach', () => {
  const { input, canvas, drawing, changed, view } = setup()
  view.devicePixelRatio = 3
  input.connect()
  input.connect()
  expect(drawing.resize).toHaveBeenCalledExactlyOnceWith(1200, 900)
  expect(view.observers[0].observe).toHaveBeenCalledExactlyOnceWith(canvas)
  expect(view.matchMedia).toHaveBeenCalledExactlyOnceWith('(resolution: 3dppx)')

  canvas.bounds = { ...canvas.bounds, width: 4000, height: 3000 }
  view.observers[0].trigger()
  expect(drawing.resize).toHaveBeenLastCalledWith(2309, 1732)
  expect(canvas.width / canvas.height).toBeCloseTo(4 / 3, 2)

  canvas.bounds = { ...canvas.bounds, width: 400, height: 300 }
  view.observers[0].trigger()
  expect(drawing.resize).toHaveBeenLastCalledWith(800, 600)
  view.devicePixelRatio = 1.5
  view.queries[0].dispatchEvent(new Event('change'))
  expect(drawing.resize).toHaveBeenLastCalledWith(600, 450)
  expect(view.matchMedia).toHaveBeenLastCalledWith('(resolution: 1.5dppx)')

  canvas.pointer('pointerdown')
  input.disconnect()
  expect(changed).toHaveBeenCalledTimes(1)
  expect(canvas.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(1)
  expect(view.observers[0].disconnect).toHaveBeenCalledTimes(1)

  const resizes = drawing.resize.mock.calls.length
  view.observers[0].trigger()
  view.queries[0].dispatchEvent(new Event('change'))
  view.queries[1].dispatchEvent(new Event('change'))
  view.dispatchEvent(new Event('resize'))
  canvas.pointer('pointerdown')
  expect(drawing.resize).toHaveBeenCalledTimes(resizes)
  expect(view.matchMedia).toHaveBeenCalledTimes(2)
  expect(drawing.begin).toHaveBeenCalledTimes(1)

  input.connect()
  canvas.pointer('pointerdown')
  canvas.pointer('pointerup')
  expect(view.observers).toHaveLength(2)
  expect(changed).toHaveBeenCalledTimes(2)
})

test('uses window resize and a ratio of one when optional facilities are absent', () => {
  const { input, canvas, drawing } = setup()
  Object.assign(canvas.ownerDocument.defaultView, { ResizeObserver: undefined, matchMedia: undefined, devicePixelRatio: NaN })
  input.connect()
  expect(drawing.resize).toHaveBeenCalledExactlyOnceWith(600, 450)

  canvas.bounds.width = 0
  canvas.ownerDocument.defaultView.dispatchEvent(new Event('resize'))
  expect(drawing.resize).toHaveBeenCalledTimes(1)

  canvas.bounds = { ...canvas.bounds, width: 320, height: 240 }
  canvas.ownerDocument.defaultView.dispatchEvent(new Event('resize'))
  expect(drawing.resize).toHaveBeenLastCalledWith(320, 240)
})

test('uses the current projection when the canvas resizes during a stroke', () => {
  const { input, canvas, drawing, changed, view } = setup()
  input.connect()
  canvas.pointer('pointerdown', { clientX: 310, clientY: 245 })
  canvas.bounds = { left: 100, top: 50, width: 320, height: 240 }
  view.observers[0].trigger()
  canvas.pointer('pointermove', { clientX: 340, clientY: 110 })
  canvas.pointer('pointerup', { clientX: 340, clientY: 110 })
  expect(drawing.begin.mock.calls[0][1]).toEqual([0.5, 0.5, 0.5])
  expect(drawing.append).toHaveBeenCalledExactlyOnceWith([0.75, 0.25, 0.5])
  expect(changed).toHaveBeenCalledTimes(1)
})

test('releasing the drawing button ends a chorded mouse stroke', () => {
  const { input, canvas, drawing, changed } = setup()
  input.connect()
  canvas.pointer('pointerdown')
  canvas.pointer('pointermove', { clientX: 30, buttons: 3 })
  canvas.pointer('pointermove', { clientX: 60, buttons: 2 })
  canvas.pointer('pointermove', { clientX: 90, buttons: 2 })
  canvas.pointer('pointerup', { button: 2, buttons: 0 })
  expect(drawing.append).toHaveBeenCalledOnce()
  expect(changed).toHaveBeenCalledOnce()
})

test('stabilization smooths motion, keeps pen pressure and reaches the release position', () => {
  const { canvas, drawing, input } = setup('pen', 100)
  input.connect()
  canvas.pointer('pointerdown', { pointerType: 'pen' })
  canvas.pointer('pointermove', { pointerType: 'pen', clientX: 20, clientY: 29, pressure: .8 })
  const [first] = drawing.append.mock.calls[0]
  expect(first[0]).toBeGreaterThan(0)
  expect(first[0]).toBeLessThan(10 / 600)
  expect(first[2]).toBe(.8)
  canvas.pointer('pointerup', { pointerType: 'pen', clientX: 310, clientY: 245 })
  expect(drawing.append).toHaveBeenLastCalledWith([.5, .5, .8])
  expect(drawing.finish).toHaveBeenCalledOnce()
})
