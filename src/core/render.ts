import { surface } from '../contract.js'
import type { ExportOptions } from '../contract.js'
import { hexColor, isRecord } from './model.js'
import type { PackedOperation, PackedStroke } from './model.js'

const maxPixels = 4_000_000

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

export class Renderer {
  constructor(private readonly context: CanvasRenderingContext2D) {
    this.#project()
  }

  #project(): void {
    const { context } = this
    const { width, height } = context.canvas
    const scale = Math.min(width / surface.width, height / surface.height)
    context.save()
    context.setTransform(
      scale, 0, 0, scale, (width - surface.width * scale) / 2, (height - surface.height * scale) / 2,
    )
    if (width * surface.height !== height * surface.width) {
      context.beginPath()
      context.rect(0, 0, surface.width, surface.height)
      context.clip()
    }
  }

  start(stroke: PackedStroke): void {
    this.context.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over'
    this.context.fillStyle = stroke.color
    paintSample(this.context, stroke, 0)
  }

  extend(stroke: PackedStroke): void {
    paintSample(this.context, stroke, stroke.used - 3)
  }

  #stroke(stroke: PackedStroke): void {
    this.start(stroke)
    for (let offset = 3; offset < stroke.used; offset += 3) paintSample(this.context, stroke, offset)
  }

  replay(operations: readonly PackedOperation[], active?: PackedStroke, resized = false): void {
    const { context } = this
    if (!resized) {
      context.restore()
      context.clearRect(0, 0, context.canvas.width, context.canvas.height)
    }
    this.#project()

    let start = operations.length
    while (start > 0 && operations[start - 1].type !== 'clear') start--
    for (let index = start; index < operations.length; index++) {
      const operation = operations[index]
      if (operation.type === 'stroke') this.#stroke(operation)
    }
    if (active) this.#stroke(active)
  }
}

export function readExportOptions(options: ExportOptions): {
  width: number
  height: number
  background: string | undefined
} {
  if (!isRecord(options)) throw new TypeError('Invalid Sketchlet PNG options')
  const { width: requestedWidth, height: requestedHeight, background } = options
  const useDefaultSize = requestedWidth === undefined && requestedHeight === undefined
  const width = useDefaultSize ? surface.width : requestedWidth
  const height = useDefaultSize ? surface.height : requestedHeight
  if (typeof width !== 'number' || typeof height !== 'number'
    || !Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0
    || width > surface.width * 2 || height > surface.height * 2
    || width * 3 !== height * 4 || width * height > maxPixels) {
    throw new RangeError('Sketchlet PNG dimensions must be 4:3 and within the pixel limit')
  }

  if (background === undefined || background === 'transparent') return { width, height, background: undefined }
  const color = hexColor(background)
  if (!color) throw new TypeError('Sketchlet PNG background must be transparent or a six-digit hex color')
  return { width, height, background: color }
}
