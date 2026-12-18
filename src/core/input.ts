import { detailDefaults, surface, type BrushDetail, type BrushMotion, type Sample } from '../contract.js'
import { inRange, usesMotion } from './detail.js'
import { supportsPressure, type Brush } from './model.js'

const maxPixels = 4_000_000
const sprayInterval = 50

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
  begin(brush: Brush, sample: Sample, motion?: BrushMotion): boolean
  append(sample: Sample, motion?: BrushMotion): boolean | void
  finish(): boolean
}

interface ActivePointer {
  id: number
  pen: boolean
  usePressure: boolean
  last: Sample
  filtered: Sample
  strength: number
  sharp: boolean
  adjustSpeed: boolean
  mode: NonNullable<BrushDetail['stabilizationMode']>
  time: number
  direction?: [x: number, y: number]
  motion?: BrushMotion
  spray?: { frame?: number; since?: number }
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

const stabilization = {
  balanced: { smoothing: 8, lag: 32 },
  responsive: { smoothing: 4, lag: 18 },
  steady: { smoothing: 12, lag: 46 },
}

const radiansToDegrees = 180 / Math.PI

export function orientation(event: PointerEvent, pen: boolean): Pick<BrushMotion, 'tilt' | 'azimuth'> {
  if (!pen) return { tilt: 0, azimuth: 0 }
  const { altitudeAngle, azimuthAngle, tiltX, tiltY } = event
  if (inRange(altitudeAngle, 0, Math.PI / 2) && altitudeAngle < Math.PI / 2 && Number.isFinite(azimuthAngle)) {
    const degrees = azimuthAngle * radiansToDegrees
    const azimuth = ((degrees % 360 + 540) % 360) - 180
    return { tilt: 1 - altitudeAngle / (Math.PI / 2), azimuth }
  }
  const x = inRange(tiltX, -90, 90) ? Math.tan(tiltX / radiansToDegrees) : 0
  const y = inRange(tiltY, -90, 90) ? Math.tan(tiltY / radiansToDegrees) : 0
  return { tilt: Math.atan(Math.hypot(x, y)) * radiansToDegrees / 90, azimuth: Math.atan2(y, x) * radiansToDegrees }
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
    private readonly allowSpray?: () => boolean,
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
    this.#cancelSpray(this.#active)
    this.#view = null

    this.finish()
  }

  finish(): void {
    const active = this.#active
    if (!active) return
    // Finish exactly under the pointer, even for sparse/coalesced input.
    if (active.filtered !== active.last) this.#drawSample(active.last, active.motion)
    this.discard()
    if (this.drawing.finish()) this.changed()
  }

  discard(): void {
    const active = this.#active
    this.#active = undefined
    this.#cancelSpray(active)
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

  #drawSample(sample: Sample, motion?: BrushMotion): boolean | void {
    return motion ? this.drawing.append(sample, motion) : this.drawing.append(sample)
  }

  #cancelSpray(active?: ActivePointer): void {
    const spray = active?.spray
    if (spray?.frame !== undefined) {
      this.#view?.cancelAnimationFrame?.(spray.frame)
      spray.frame = undefined
    }
  }

  #scheduleSpray(active: ActivePointer): void {
    const { spray } = active
    const view = this.#view
    if (this.#active !== active || !spray || typeof view?.requestAnimationFrame !== 'function') return
    spray.frame = view.requestAnimationFrame(time => {
      spray.frame = undefined
      if (this.#active !== active) return
      spray.since ??= time
      if (time - spray.since >= sprayInterval) {
        // Stationary spray paints without a corresponding pointer event.
        if (this.allowSpray?.() === false) return
        spray.since = time
        active.time = time
        // Let stabilization settle under the pointer, then record stationary dabs at that position.
        active.filtered = active.last
        if (active.motion?.speed) active.motion = { ...active.motion, speed: 0 }
        if (this.#drawSample(active.last, active.motion) === false) return
      }
      this.#scheduleSpray(active)
    })
  }

  #append(active: ActivePointer, event: PointerEvent, rect: Coordinates, pressure: number, released = false): void {
    const sample = this.#sample(event, rect, pressure)
    if (!sample) return

    const rawX = (sample[0] - active.last[0]) * surface.width
    const rawY = (sample[1] - active.last[1]) * surface.height
    const elapsed = event.timeStamp - active.time
    const moved = rawX !== 0 || rawY !== 0
    const speed = active.motion || active.adjustSpeed
      ? clamp(Math.hypot(rawX, rawY) / (elapsed > 0 ? elapsed : 16) / 2)
      : 0
    active.time = event.timeStamp

    let motion = active.motion
    if (motion) {
      const angles = released ? motion : orientation(event, active.pen)
      motion = { tilt: angles.tilt, azimuth: angles.azimuth, speed: moved ? speed : motion.speed }
    }
    if (!moved && sample[2] === active.last[2] && motion?.tilt === active.motion?.tilt && motion?.azimuth === active.motion?.azimuth) return
    if (active.spray) active.spray.since = undefined

    let previous = active.filtered
    if (active.strength) {
      const rawDistance = active.sharp && moved ? Math.hypot(rawX, rawY) : 0
      if (rawDistance) {
        const direction: [number, number] = [rawX / rawDistance, rawY / rawDistance]
        const past = active.direction
        if (past && past[0] * direction[0] + past[1] * direction[1] < 0.5 && previous !== active.last) {
          // Anchor the turn before smoothing resumes on the new segment.
          previous = active.last
          this.#drawSample(previous, active.motion)
        }
        active.direction = direction
      }

      // Spatially bound the lag so a fast drag cannot leave a long trailing line.
      const { smoothing, lag } = stabilization[active.mode]
      const strength = active.adjustSpeed ? active.strength * (1.25 - speed) : active.strength
      const dx = sample[0] - previous[0], dy = sample[1] - previous[1]
      const distance = Math.hypot(dx * surface.width, dy * surface.height)
      const mix = Math.max(1 / (1 + smoothing * strength), 1 - lag * strength / (distance || 1))
      active.filtered = [previous[0] + dx * mix, previous[1] + dy * mix, sample[2]]
    } else {
      active.filtered = sample
    }
    active.last = sample
    active.motion = motion
    this.#drawSample(active.filtered, motion)
  }

  #down = (event: PointerEvent): void => {
    if (event.defaultPrevented || this.#active || !event.isPrimary || event.button !== 0) return
    let brush = this.brush()
    if (!brush) return

    const detail = brush.brush?.detail
    const pen = event.pointerType === 'pen'
    if (!pen && brush.brush && detail && (detail.sizeTilt || detail.sizeTiltMax ||
      detail.opacityTilt || (detail.opacityTiltMax ?? 100) > 100 || detail.densityTilt)) {
      brush = { ...brush, brush: { ...brush.brush, detail: { ...detail, ignoreTilt: true } } }
    }
    const usePressure = pen && supportsPressure(brush)
    const sample = this.#sample(event, this.bounds(), usePressure ? penPressure(event.pressure) : 0.5)
    if (!sample) return
    const motion = usesMotion(detail) ? { ...orientation(event, pen), speed: 0 } : undefined
    if (!(motion ? this.drawing.begin(brush, sample, motion) : this.drawing.begin(brush, sample))) return

    const active: ActivePointer = {
      id: event.pointerId, pen, usePressure, last: sample, filtered: sample, strength: clamp(this.stabilization() / 100),
      sharp: !!detail?.sharp, adjustSpeed: !!detail?.adjustSpeed, mode: detail?.stabilizationMode ?? detailDefaults.stabilizationMode,
      time: event.timeStamp, motion,
      ...(detail?.continuous && { spray: {} }),
    }
    this.#active = active
    event.preventDefault()
    try {
      this.canvas.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic pointer events can have no active pointer to capture.
    }
    this.started?.()
    this.canvas.focus({ preventScroll: true })
    this.#scheduleSpray(active)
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
    this.#append(active, event, this.bounds(), active.last[2], true)
    this.finish()
  }

  #end = (event: PointerEvent): void => {
    if (this.#active?.id === event.pointerId) this.finish()
  }

  #leave = (event: PointerEvent): void => {
    if (!this.canvas.hasPointerCapture(event.pointerId)) this.#end(event)
  }
}
