import type { Brush } from './model.js'
import { surface, type Sample } from '../contract.js'

const maxPixels = 4_000_000

export interface Coordinates {
  width: number
  height: number
  local(clientX: number, clientY: number): [number, number]
}

function defaultBounds(canvas: HTMLCanvasElement): Coordinates {
  const { left, top, width, height } = canvas.getBoundingClientRect()
  return { width, height, local: (x, y) => [x - left, y - top] }
}

interface Target {
  resize(width: number, height: number): void
  begin(brush: Brush, sample: Sample): boolean
  append(sample: Sample): void
  finish(): boolean
}

interface ActivePointer {
  id: number
  usePressure: boolean
  last: Sample
  filtered: Sample
  strength: number
}

type View = NonNullable<Document['defaultView']>

function pixelRatio(view: View | null): number {
  const ratio = view?.devicePixelRatio ?? 1
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function penPressure(pressure: number): number {
  return Number.isFinite(pressure) && pressure > 0 ? clamp(pressure) : 0.5
}

export class Input {
  #connected = false
  #view: View | null = null
  #observer?: ResizeObserver
  #resolution?: MediaQueryList
  #active?: ActivePointer

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly drawing: Target,
    private readonly brush: () => Brush | null,
    private readonly changed: () => void,
    private readonly started?: () => void,
    private readonly bounds: () => Coordinates = () => defaultBounds(canvas),
    private readonly stabilization: () => number = () => 0,
    private readonly resolutionChanged?: (ratio: number) => void,
  ) {}

  connect(): void {
    if (this.#connected) return
    this.#connected = true

    this.canvas.addEventListener('pointerdown', this.#down)
    this.canvas.addEventListener('pointermove', this.#move)
    this.canvas.addEventListener('pointerup', this.#up)
    this.canvas.addEventListener('pointercancel', this.#end)
    this.canvas.addEventListener('lostpointercapture', this.#end)
    this.canvas.addEventListener('pointerleave', this.#leave)

    this.#view = this.canvas.ownerDocument.defaultView
    const Observer = this.#view?.ResizeObserver
    if (typeof Observer === 'function') {
      this.#observer = new Observer(this.refresh)
      this.#observer.observe(this.canvas)
    }
    this.#view?.addEventListener('resize', this.refresh)
    this.#watchResolution()
    this.refresh()
  }

  disconnect(): void {
    if (!this.#connected) return
    this.#connected = false

    this.canvas.removeEventListener('pointerdown', this.#down)
    this.canvas.removeEventListener('pointermove', this.#move)
    this.canvas.removeEventListener('pointerup', this.#up)
    this.canvas.removeEventListener('pointercancel', this.#end)
    this.canvas.removeEventListener('lostpointercapture', this.#end)
    this.canvas.removeEventListener('pointerleave', this.#leave)

    this.#observer?.disconnect()
    this.#observer = undefined
    this.#view?.removeEventListener('resize', this.refresh)
    this.#resolution?.removeEventListener('change', this.#resolutionChanged)
    this.#resolution = undefined
    this.#view = null

    this.finish()
  }

  finish(): void {
    const active = this.#active
    if (!active) return
    // Finish exactly under the pointer, even for sparse/coalesced input.
    if (active.filtered !== active.last) this.drawing.append(active.last)
    this.discard()
    if (this.drawing.finish()) this.changed()
  }

  discard(): void {
    const active = this.#active
    this.#active = undefined
    if (active && this.canvas.hasPointerCapture(active.id)) {
      this.canvas.releasePointerCapture(active.id)
    }
  }

  refresh = (): void => {
    if (!this.#connected) return
    const { width, height } = this.bounds()
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return

    const scale = Math.min(2, pixelRatio(this.#view), Math.sqrt(maxPixels / width / height))
    const pixelWidth = Math.min(maxPixels, Math.max(1, Math.floor(width * scale)))
    const pixelHeight = Math.min(Math.floor(maxPixels / pixelWidth), Math.max(1, Math.floor(height * scale)))
    this.drawing.resize(pixelWidth, pixelHeight)
  }

  #watchResolution(): void {
    this.#resolution?.removeEventListener('change', this.#resolutionChanged)
    const ratio = pixelRatio(this.#view)
    this.resolutionChanged?.(ratio)
    this.#resolution = this.#view?.matchMedia?.('(resolution: ' + ratio + 'dppx)')
    this.#resolution?.addEventListener('change', this.#resolutionChanged)
  }

  #resolutionChanged = (): void => {
    this.#watchResolution()
    this.refresh()
  }

  #sample(event: PointerEvent, rect: Coordinates, pressure: number): Sample | undefined {
    if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height) || rect.width <= 0 || rect.height <= 0) return

    // Match the renderer's centered projection, including backing pixel rounding.
    const { width, height } = this.canvas
    const scale = Math.min(width / surface.width, height / surface.height)
    if (scale <= 0) return
    const drawnWidth = surface.width * scale
    const drawnHeight = surface.height * scale
    const [localX, localY] = rect.local(event.clientX, event.clientY)
    const x = localX / rect.width * width
    const y = localY / rect.height * height
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    return [
      clamp((x - (width - drawnWidth) / 2) / drawnWidth),
      clamp((y - (height - drawnHeight) / 2) / drawnHeight),
      pressure,
    ]
  }

  #append(active: ActivePointer, event: PointerEvent, rect: Coordinates, pressure: number): void {
    const sample = this.#sample(event, rect, pressure)
    if (sample && sample.some((value, index) => value !== active.last[index])) {
      const previous = active.filtered
      active.last = sample
      if (active.strength) {
        // Spatially bound the lag so a fast drag cannot leave a long trailing line.
        const dx = sample[0] - previous[0], dy = sample[1] - previous[1]
        const distance = Math.hypot(dx * surface.width, dy * surface.height)
        const mix = Math.max(1 / (1 + 8 * active.strength), 1 - 32 * active.strength / (distance || 1))
        active.filtered = [previous[0] + dx * mix, previous[1] + dy * mix, sample[2]]
      } else active.filtered = sample
      this.drawing.append(active.filtered)
    }
  }

  #down = (event: PointerEvent): void => {
    if (event.defaultPrevented || this.#active || !event.isPrimary || event.button !== 0) return
    const brush = this.brush()
    if (!brush) return

    const usePressure = event.pointerType === 'pen' && (brush.brush?.pressure ?? brush.tool === 'pen')
    const sample = this.#sample(event, this.bounds(), usePressure ? penPressure(event.pressure) : 0.5)
    if (!sample || !this.drawing.begin(brush, sample)) return

    this.#active = { id: event.pointerId, usePressure, last: sample, filtered: sample, strength: this.stabilization() / 100 }
    event.preventDefault()
    try {
      this.canvas.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic pointer events can have no active pointer to capture.
    }
    this.started?.()
    this.canvas.focus({ preventScroll: true })
  }

  #move = (event: PointerEvent): void => {
    const active = this.#active
    if (active?.id !== event.pointerId) return

    // Chorded buttons report pointermove when the drawing button is released first.
    if ((event.pointerType === 'mouse' || event.pointerType === 'pen') && !(event.buttons & 1)) {
      this.finish()
      return
    }
    const rect = this.bounds()
    const events = event.getCoalescedEvents?.()
    for (const point of events?.length ? events : [event]) {
      this.#append(active, point, rect, active.usePressure ? penPressure(point.pressure) : 0.5)
    }
  }

  #up = (event: PointerEvent): void => {
    const active = this.#active
    if (active?.id !== event.pointerId) return
    this.#append(active, event, this.bounds(), active.last[2])
    this.finish()
  }

  #end = (event: PointerEvent): void => {
    if (this.#active?.id === event.pointerId) this.finish()
  }

  #leave = (event: PointerEvent): void => {
    if (!this.canvas.hasPointerCapture(event.pointerId)) this.#end(event)
  }
}
