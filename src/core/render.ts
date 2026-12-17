import { surface } from '../contract.js'
import type { BrushSettings, BrushTip } from '../contract.js'
import { AdvancedStroke, brushDetail } from './advanced.js'
import type { PackedFill, PackedOperation, PackedRegion, PackedStroke } from './model.js'
import { maskBounds, unpackMask } from './region.js'
import { warp } from './warp.js'

export function resizeCanvas(canvas: HTMLCanvasElement, width: number, height: number): void {
  // Shrink before expanding so the intermediate backing store stays within budget.
  if (width < canvas.width) canvas.width = width
  if (height !== canvas.height) canvas.height = height
  if (width !== canvas.width) canvas.width = width
}

function radius(stroke: PackedStroke, offset: number): number {
  return stroke.size / 2 * (stroke.pressureSensitive ? 0.5 + stroke.samples[offset + 2] : 1)
}

function dot(context: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  context.beginPath()
  context.arc(x, y, radius, 0, Math.PI * 2)
  context.fill()
}

function paintSample(context: CanvasRenderingContext2D, stroke: PackedStroke, offset: number): void {
  const { samples } = stroke
  const x = samples[offset] * surface.width
  const y = samples[offset + 1] * surface.height
  const nextRadius = radius(stroke, offset)
  if (offset === 0) {
    dot(context, x, y, nextRadius)
    return
  }

  const previousX = samples[offset - 3] * surface.width
  const previousY = samples[offset - 2] * surface.height
  const previousRadius = radius(stroke, offset - 3)
  const dx = x - previousX
  const dy = y - previousY
  const distance = Math.hypot(dx, dy)
  const radiusDifference = nextRadius - previousRadius
  // With nested circles the larger dot already covers the entire segment.
  if (distance <= Math.abs(radiusDifference)) {
    if (radiusDifference > 0) dot(context, x, y, nextRadius)
    return
  }

  // Join the two brush circles along their external tangents, capping the new end.
  // The first circle was already painted by the previous sample.
  const heading = Math.atan2(dy, dx)
  const tilt = Math.acos(-radiusDifference / distance)
  const start = heading - tilt
  const end = heading + tilt
  const startX = Math.cos(start)
  const startY = Math.sin(start)
  context.beginPath()
  context.moveTo(previousX + previousRadius * startX, previousY + previousRadius * startY)
  context.lineTo(x + nextRadius * startX, y + nextRadius * startY)
  context.arc(x, y, nextRadius, start, end)
  context.lineTo(previousX + previousRadius * Math.cos(end), previousY + previousRadius * Math.sin(end))
  context.closePath()
  context.fill()
}

function projection({ width, height }: HTMLCanvasElement) {
  const scale = Math.min(width / surface.width, height / surface.height)
  return { scale, x: (width - surface.width * scale) / 2, y: (height - surface.height * scale) / 2 }
}

function project(context: CanvasRenderingContext2D): void {
  const { canvas } = context
  const { scale, x, y } = projection(canvas)
  context.save()
  context.setTransform(scale, 0, 0, scale, x, y)
  if (canvas.width * surface.height !== canvas.height * surface.width) {
    context.beginPath()
    context.rect(0, 0, surface.width, surface.height)
    context.clip()
  }
}

function readTipPixels(context: CanvasRenderingContext2D, tip: BrushTip, color: string, hardness: number): void {
  const image = context.createImageData(tip.width, tip.height)
  const alpha = atob(tip.alpha)
  const rgb = Number.parseInt(color.slice(1), 16)
  const gamma = 1 + (100 - hardness) / 50
  for (let index = 0, offset = 0; index < alpha.length; index++, offset += 4) {
    image.data[offset] = rgb >>> 16
    image.data[offset + 1] = (rgb >>> 8) & 0xff
    image.data[offset + 2] = rgb & 0xff
    image.data[offset + 3] = (alpha.charCodeAt(index) / 255) ** gamma * 255
  }
  context.putImageData(image, 0, 0)
}

interface StampKey {
  color: string
  hardness: number
  tip?: BrushTip
}

interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

class StudioStroke {
  #distanceFromDab = 0
  #dabCount = 0
  #dirty?: Bounds
  readonly #width: number
  readonly #height: number
  readonly #angle: number
  readonly #spacing: number
  readonly #segmentDabs: number

  constructor(
    private readonly context: CanvasRenderingContext2D,
    private readonly settings: BrushSettings,
    size: number,
    private readonly image?: HTMLCanvasElement,
    readonly layer?: CanvasRenderingContext2D,
    readonly baseline?: CanvasRenderingContext2D,
  ) {
    const { tip } = settings
    const longestSide = tip ? Math.max(tip.width, tip.height) : 1
    this.#width = tip ? tip.width / longestSide : 1
    this.#height = (tip ? tip.height / longestSide : 1) * settings.roundness / 100
    this.#angle = settings.angle * Math.PI / 180
    this.#spacing = Math.max(0.35, size * settings.spacing / 100)
    // Keep long input jumps and exceptionally wide tips from flooding the canvas with dabs.
    const maxDabArea = size ** 2 * 2.25 * this.#width * this.#height
    this.#segmentDabs = Math.max(1, Math.min(64, Math.floor(4_000_000 / maxDabArea)))
  }

  get opacity(): number {
    return this.settings.opacity / 100
  }

  takeDirty(): Bounds | undefined {
    const bounds = this.#dirty
    this.#dirty = undefined
    return bounds
  }

  #dab(x: number, y: number, diameter: number): void {
    const { context, image } = this
    const width = diameter * this.#width
    const height = diameter * this.#height
    if (this.#angle) {
      context.save()
      context.translate(x, y)
      context.rotate(this.#angle)
      if (image) context.drawImage(image, -width / 2, -height / 2, width, height)
      else {
        // Like the advanced stamp, draw rotated ellipses in local coordinates
        // so Chromium uses the same antialiasing during drawing and replay.
        context.beginPath()
        context.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2)
        context.fill()
      }
      context.restore()
    } else if (image) {
      context.drawImage(image, x - width / 2, y - height / 2, width, height)
    } else {
      context.beginPath()
      context.ellipse(x, y, width / 2, height / 2, 0, 0, Math.PI * 2)
      context.fill()
    }
    this.#dabCount++

    if (!this.layer) return
    // Enclose a rectangular imported tip under any rotation.
    const radius = Math.hypot(width, height) / 2
    const dirty = this.#dirty
    this.#dirty = dirty ? {
      left: Math.min(dirty.left, x - radius), top: Math.min(dirty.top, y - radius),
      right: Math.max(dirty.right, x + radius), bottom: Math.max(dirty.bottom, y + radius),
    } : { left: x - radius, top: y - radius, right: x + radius, bottom: y + radius }
  }

  paint(stroke: PackedStroke, offset: number): void {
    const { samples } = stroke
    const x = samples[offset] * surface.width
    const y = samples[offset + 1] * surface.height
    const diameter = radius(stroke, offset) * 2
    if (offset === 0) {
      this.#dab(x, y, diameter)
      return
    }

    const startX = samples[offset - 3] * surface.width
    const startY = samples[offset - 2] * surface.height
    const dx = x - startX
    const dy = y - startY
    const distance = Math.hypot(dx, dy)
    const startDiameter = radius(stroke, offset - 3) * 2
    if (distance === 0) {
      if (diameter > startDiameter) this.#dab(x, y, diameter)
      return
    }

    const spacing = Math.max(this.#spacing * Math.max(1, this.#dabCount / 8192), distance / this.#segmentDabs)
    let along = Math.max(0, spacing - this.#distanceFromDab)
    if (along > distance) {
      this.#distanceFromDab += distance
      return
    }

    for (; along <= distance; along += spacing) {
      const fraction = along / distance
      this.#dab(startX + dx * fraction, startY + dy * fraction, startDiameter + (diameter - startDiameter) * fraction)
    }
    this.#distanceFromDab = distance - (along - spacing)
  }
}

export class Renderer {
  #clipped = false
  #studio?: StudioStroke
  #advanced?: AdvancedStroke
  #pendingDirection?: PackedStroke
  #stamp?: CanvasRenderingContext2D
  #stampKey?: StampKey
  #layer?: CanvasRenderingContext2D
  #baseline?: CanvasRenderingContext2D

  constructor(private readonly context: CanvasRenderingContext2D) {
    project(context)
  }

  #newContext(): CanvasRenderingContext2D | undefined {
    return this.context.canvas.ownerDocument.createElement('canvas').getContext('2d') ?? undefined
  }

  #stampImage({ hardness, tip }: BrushSettings, color: string): HTMLCanvasElement | undefined {
    if (!tip && hardness === 100) return
    const context = this.#stamp ??= this.#newContext()
    if (!context) return
    const { canvas } = context
    const key = this.#stampKey
    if (key?.color === color && key.hardness === hardness && key.tip?.alpha === tip?.alpha
      && key.tip?.width === tip?.width && key.tip?.height === tip?.height) return canvas

    this.#stampKey = { color, hardness, tip }
    resizeCanvas(canvas, tip?.width ?? 256, tip?.height ?? 256)
    if (tip) {
      readTipPixels(context, tip, color, hardness)
    } else {
      context.clearRect(0, 0, 256, 256)
      const gradient = context.createRadialGradient(128, 128, 128 * hardness / 100, 128, 128, 128)
      gradient.addColorStop(0, color)
      gradient.addColorStop(1, `${color}00`)
      context.fillStyle = gradient
      context.fillRect(0, 0, 256, 256)
    }
    return canvas
  }

  // Keep the stroke clip below the projection on the context stack. Brush
  // compositing can switch to backing coordinates without losing the clip.
  #clip(runs?: Uint32Array) {
    if (!runs && !this.#clipped) return
    const ctx = this.context
    ctx.restore()
    if (this.#clipped) ctx.restore()
    this.#clipped = !!runs
    if (runs) {
      ctx.save()
      const { scale, x, y } = projection(ctx.canvas)
      ctx.setTransform(scale, 0, 0, scale, x, y)
      ctx.beginPath()
      for (let i = 0; i < runs.length; i += 3) {
        if (runs[i + 2] >= 128) ctx.rect(runs[i] % surface.width, Math.floor(runs[i] / surface.width), runs[i + 1], 1)
      }
      ctx.clip()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
    }
    project(ctx)
  }

  #start(stroke: PackedStroke, live: boolean): void {
    this.#advanced?.release()
    this.#advanced = undefined
    this.#studio?.layer?.restore()
    this.#studio = undefined
    const { context } = this
    const mode = stroke.alphaLock ? 'source-atop' : stroke.tool === 'eraser' ? 'destination-out' : 'source-over'
    context.globalCompositeOperation = mode
    context.fillStyle = stroke.color
    const { brush } = stroke
    const detail = brush && brushDetail(brush)
    if (brush && detail && context.canvas.width && context.canvas.height) {
      context.globalAlpha = 1
      this.#advanced = new AdvancedStroke(context, projection(context.canvas), brush, detail, stroke, live)
      // Wait for the first real segment before placing a directional tip.
      // Stationary pen samples are replayed with that same heading.
      if (detail.angleMode === 'direction' || detail.ribbon) this.#pendingDirection = stroke
      else this.#advanced.paint(stroke, 0)
      return
    }
    // A solid round brush has a continuous outline even when the browser
    // sends only two widely separated samples for a fast pen movement.
    if (!brush || (!brush.tip && brush.opacity === 100 && brush.flow === 100 &&
      brush.hardness === 100 && brush.roundness === 100 && brush.spacing <= 10)) {
      context.globalAlpha = 1
      paintSample(context, stroke, 0)
      return
    }

    let layer: CanvasRenderingContext2D | undefined
    let baseline: CanvasRenderingContext2D | undefined
    if (brush.opacity < 100) {
      layer = this.#layer ??= this.#newContext()
      if (live) {
        baseline = this.#baseline ??= this.#newContext()
        if (!baseline) layer = undefined
      }
    }
    if (layer) {
      const { width, height } = context.canvas
      resizeCanvas(layer.canvas, width, height)
      layer.clearRect(0, 0, width, height)
      project(layer)
      layer.fillStyle = stroke.color
      if (baseline) {
        resizeCanvas(baseline.canvas, width, height)
        baseline.clearRect(0, 0, width, height)
        baseline.drawImage(context.canvas, 0, 0)
      }
    }

    const target = layer ?? context
    target.globalAlpha = brush.flow / 100 * (layer ? 1 : brush.opacity / 100)
    this.#studio = new StudioStroke(target, brush, stroke.size, this.#stampImage(brush, stroke.color), layer, baseline)
    this.#studio.paint(stroke, 0)
  }

  #composite(stroke: PackedStroke): void {
    if (this.#advanced) {
      if (this.#advanced.hasComposite) {
        this.context.restore()
        this.#advanced.composite()
        project(this.context)
      }
      return
    }
    const studio = this.#studio
    if (!studio?.layer) return
    const dirty = studio.takeDirty()
    if (!dirty) return

    const { context } = this
    const { canvas } = context
    const { scale, x, y } = projection(canvas)
    const left = Math.max(0, Math.floor(x + dirty.left * scale) - 2)
    const top = Math.max(0, Math.floor(y + dirty.top * scale) - 2)
    const width = Math.min(canvas.width, Math.ceil(x + dirty.right * scale) + 2) - left
    const height = Math.min(canvas.height, Math.ceil(y + dirty.bottom * scale) + 2) - top
    if (width <= 0 || height <= 0) return
    const region = [left, top, width, height] as const

    // Composite the stroke in backing pixels, including the layer's projected clipping.
    context.restore()
    context.save()
    if (studio.baseline) {
      context.clearRect(...region)
      context.drawImage(studio.baseline.canvas, ...region, ...region)
    }
    context.globalAlpha = studio.opacity
    context.globalCompositeOperation = stroke.alphaLock ? 'source-atop' : stroke.tool === 'eraser' ? 'destination-out' : 'source-over'
    context.drawImage(studio.layer.canvas, ...region, ...region)
    context.restore()
    project(context)
  }

  start(stroke: PackedStroke): void {
    this.#clip(stroke.clip)
    this.#start(stroke, true)
    this.#composite(stroke)
  }

  extend(stroke: PackedStroke): void {
    this.#paint(stroke, stroke.used - 3)
    this.#composite(stroke)
  }

  finish(): void {
    if (this.#pendingDirection) {
      const stroke = this.#pendingDirection
      this.#startDirection(stroke, stroke.used, 0)
      this.#composite(stroke)
    }
    this.#clip()
    this.#advanced?.release()
    this.#advanced = undefined
    this.#studio = undefined
    this.context.globalAlpha = 1
    if (this.#layer) resizeCanvas(this.#layer.canvas, 0, 0)
    if (this.#baseline) resizeCanvas(this.#baseline.canvas, 0, 0)
  }

  #startDirection(stroke: PackedStroke, end: number, heading: number): void {
    this.#pendingDirection = undefined
    this.#advanced!.paint(stroke, 0, heading)
    for (let i = 3; i < end; i += 3) this.#advanced!.paint(stroke, i)
  }

  #paint(stroke: PackedStroke, offset: number): void {
    if (this.#pendingDirection) {
      const { samples } = stroke
      const dx = (samples[offset] - samples[0]) * surface.width
      const dy = (samples[offset + 1] - samples[1]) * surface.height
      if (!dx && !dy) return
      this.#startDirection(stroke, offset, Math.atan2(dy, dx))
    }
    if (this.#advanced) this.#advanced.paint(stroke, offset)
    else if (this.#studio) this.#studio.paint(stroke, offset)
    else paintSample(this.context, stroke, offset)
  }

  area({ color, opacity, runs, alphaLock }: PackedFill): void {
    // Assemble coverage before scaling so adjacent rows never leave seams.
    const layer = this.#newContext()
    if (!layer) throw new Error('Could not create a fill surface')
    const width = surface.width
    const top = Math.floor(runs[0] / width)
    const height = Math.floor(runs[runs.length - 3] / width) - top + 1
    resizeCanvas(layer.canvas, width, height)
    layer.clearRect(0, 0, width, height)
    layer.fillStyle = color
    for (let i = 0; i < runs.length; i += 3) {
      layer.globalAlpha = runs[i + 2] / 255
      layer.fillRect(runs[i] % width, Math.floor(runs[i] / width) - top, runs[i + 1], 1)
    }
    const { context } = this
    context.save()
    context.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over'
    context.globalAlpha = opacity / 100
    context.drawImage(layer.canvas, 0, top)
    context.restore()
    resizeCanvas(layer.canvas, 0, 0)
  }

  complete(stroke: PackedStroke): void {
    this.#stroke(stroke)
    this.finish()
  }

  #stroke(stroke: PackedStroke, live = false): void {
    this.#clip(stroke.clip)
    if (stroke.fill) {
      const { context } = this
      context.save()
      context.globalCompositeOperation = stroke.alphaLock ? 'source-atop' : 'source-over'
      context.globalAlpha = stroke.brush!.opacity / 100
      context.fillStyle = stroke.color
      context.beginPath()
      for (let i = 0; i < stroke.used; i += 3) {
        context.lineTo(stroke.samples[i] * surface.width, stroke.samples[i + 1] * surface.height)
      }
      context.closePath()
      context.fill('evenodd')
      context.restore()
      return
    }
    this.#start(stroke, live)
    for (let offset = 3; offset < stroke.used; offset += 3) this.#paint(stroke, offset)
    if (!live && this.#pendingDirection) this.#startDirection(stroke, stroke.used, 0)
    this.#composite(stroke)
  }

  #region({ runs, action, quad }: PackedRegion) {
    const ctx = this.context
    if (!ctx.canvas.width || !ctx.canvas.height) return
    if (quad) {
      const mask = unpackMask(runs)
      const result = warp(ctx.canvas, mask, maskBounds(mask)!, quad)
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'copy'
      ctx.drawImage(result, 0, 0)
      ctx.restore()
      resizeCanvas(result, 0, 0)
      return
    }
    const layer = this.#newContext()!
    resizeCanvas(layer.canvas, surface.width, surface.height)
    for (let i = 0; i < runs.length; i += 3) {
      layer.globalAlpha = runs[i + 2] / 255
      layer.fillRect(runs[i] % surface.width, Math.floor(runs[i] / surface.width), runs[i + 1], 1)
    }
    ctx.save()
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = action === 'copy' ? 'destination-in' : 'destination-out'
    ctx.drawImage(layer.canvas, 0, 0)
    ctx.restore()
    resizeCanvas(layer.canvas, 0, 0)
  }

  replay(
    operations: readonly PackedOperation[], active?: PackedStroke, resized = false, continueActive = false,
  ): void {
    const { context } = this
    this.finish()
    if (!resized) {
      context.restore()
      context.clearRect(0, 0, context.canvas.width, context.canvas.height)
    }
    project(context)

    let start = operations.length
    while (start > 0 && operations[start - 1].type !== 'clear') start--
    for (let index = start; index < operations.length; index++) {
      const operation = operations[index]
      if (operation.type === 'stroke') this.#stroke(operation)
      else {
        this.#clip()
        if (operation.type === 'fill') this.area(operation)
        else if (operation.type === 'region') this.#region(operation)
      }
    }
    if (active) this.#stroke(active, continueActive)
    if (!active || !continueActive) this.finish()
  }
}
