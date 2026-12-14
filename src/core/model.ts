import { maxOperations, maxSamples, sizes, surface } from '../contract.js'
import type { AreaFill, BrushSettings, BrushTip, Operation, Sample, Tool } from '../contract.js'

const maxTipBytes = 4 * 1024 * 1024
const base64Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function maskKey(tip: BrushTip) {
  return tip.width + ':' + tip.alpha
}

export class TipBudget {
  readonly #masks = new Map<string, { alpha: string, count: number }>()
  #bytes = 0

  add(tip: BrushTip | undefined): boolean {
    if (!tip) return true
    const existing = this.#masks.get(maskKey(tip))
    if (existing) {
      // Retain one copy even when the document supplied separate strings for every stroke.
      tip.alpha = existing.alpha
      existing.count++
      return true
    }
    const bytes = tip.width * tip.height
    if (this.#bytes + bytes > maxTipBytes) return false
    this.#masks.set(maskKey(tip), { alpha: tip.alpha, count: 1 })
    this.#bytes += bytes
    return true
  }

  delete(tip: BrushTip | undefined): void {
    if (!tip) return
    const mask = this.#masks.get(maskKey(tip))
    if (!mask) return
    if (mask.count === 1) {
      this.#masks.delete(maskKey(tip))
      this.#bytes -= tip.width * tip.height
    } else {
      mask.count--
    }
  }
}

export interface Brush {
  tool: Tool
  size: number
  color: string
  brush?: BrushSettings
}

export interface PackedStroke extends Brush {
  fill?: true
  type: 'stroke'
  samples: Float32Array
  used: number
  pressureSensitive: boolean
}

export type PackedFill = Omit<AreaFill, 'runs'> & { runs: Uint32Array }
export type PackedOperation = PackedStroke | PackedFill | { type: 'clear' }

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function hexColor(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value)) {
    return value.toLowerCase()
  }
}

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function readTip(value: unknown): BrushTip | undefined {
  if (!isRecord(value)) return
  const { width, height, alpha } = value
  if (!inRange(width, 1, 256) || !Number.isInteger(width)
    || !inRange(height, 1, 256) || !Number.isInteger(height) || typeof alpha !== 'string') return
  const bytes = width * height
  const padding = (3 - bytes % 3) % 3
  if (alpha.length !== Math.ceil(bytes / 3) * 4) return
  const dataLength = alpha.length - padding
  if (/[^A-Za-z0-9+/]/.test(alpha.slice(0, dataLength))
    || alpha.slice(dataLength) !== '='.repeat(padding)) return
  if (padding && base64Alphabet.indexOf(alpha[dataLength - 1]) % 2 ** (padding * 2) !== 0) return
  return { width, height, alpha }
}

function readSettings(value: unknown, table?: BrushTip[]): BrushSettings | undefined {
  if (!isRecord(value)) return
  const { opacity, flow, hardness, spacing, roundness, angle, pressure, tip: sourceTip } = value
  if (!inRange(opacity, 1, 100) || !inRange(flow, 1, 100) || !inRange(hardness, 0, 100)
    || !inRange(spacing, 1, 500) || !inRange(roundness, 1, 100) || !inRange(angle, -180, 180)
    || typeof pressure !== 'boolean') return
  let tip: BrushTip | undefined
  if (sourceTip !== undefined) {
    if (table) {
      if (!inRange(sourceTip, 0, table.length - 1) || !Number.isInteger(sourceTip)) return
      tip = table[sourceTip]
    } else tip = readTip(sourceTip)
    if (!tip) return
  }
  return { opacity, flow, hardness, spacing, roundness, angle, pressure, ...(tip && { tip }) }
}

export function readBrush(tool: unknown, size: unknown, value: unknown, studio?: unknown, table?: BrushTip[]): Brush | undefined {
  const color = hexColor(value)
  if ((tool !== 'pen' && tool !== 'eraser') || !color) return
  if (studio === undefined) {
    if (!inRange(size, sizes[tool].min, sizes[tool].max) || !Number.isInteger(size)) return
    return { tool, size, color }
  }
  if (!inRange(size, 0.7, 2000)) return
  const brush = readSettings(studio, table)
  if (brush) return { tool, size, color, brush }
}

export function supportsPressure(brush: Brush): boolean {
  return brush.brush?.pressure ?? brush.tool === 'pen'
}

export function variesPressure(min: number, max: number): boolean {
  // Allow for the rounding of both endpoints when storing the pressure in float32.
  return max - min >= 0.05 - 2 ** -24
}

function unitNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
}

function liveUnit(value: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback
}

export function writeLiveSample(samples: Float32Array, offset: number, sample: Sample): void {
  samples[offset] = liveUnit(sample[0], 0)
  samples[offset + 1] = liveUnit(sample[1], 0)
  samples[offset + 2] = liveUnit(sample[2], 0.5)
}

function readStroke(value: Record<string, unknown>, remainingSamples: number, table: BrushTip[]): PackedStroke {
  const brush = readBrush(value.tool, value.size, value.color, value.brush, table)
  const entries = value.samples
  if (!brush || !Array.isArray(entries)) throw new TypeError('Invalid Sketchlet stroke')
  const count = entries.length
  if (!Number.isInteger(count) || count < 1) throw new TypeError('Invalid Sketchlet stroke sample count')
  if (count > remainingSamples) throw new RangeError('Sketchlet document exceeds the sample limit')

  const samples = new Float32Array(count * 3)
  let min = 1
  let max = 0
  for (let index = 0; index < count; index++) {
    const sample: unknown = entries[index]
    if (!Array.isArray(sample) || sample.length !== 3) throw new TypeError('Invalid Sketchlet sample')
    const x: unknown = sample[0]
    const y: unknown = sample[1]
    const pressure: unknown = sample[2]
    if (!unitNumber(x) || !unitNumber(y) || !unitNumber(pressure)) {
      throw new TypeError('Sketchlet samples must contain finite numbers between 0 and 1')
    }
    const offset = index * 3
    samples[offset] = x
    samples[offset + 1] = y
    const packedPressure = Math.fround(pressure)
    samples[offset + 2] = packedPressure
    min = Math.min(min, packedPressure)
    max = Math.max(max, packedPressure)
  }

  return {
    type: 'stroke',
    ...brush,
    samples,
    used: samples.length,
    pressureSensitive: supportsPressure(brush) && variesPressure(min, max),
  }
}

function readArea(entry: Record<string, unknown>, remaining: number): PackedFill {
  const { runs, opacity } = entry
  const color = hexColor(entry.color)
  if (!color || !inRange(opacity, 1, 100) || !Array.isArray(runs) || !runs.length || runs.length % 3) {
    throw new TypeError('Invalid Sketchlet area fill')
  }
  if (runs.length / 3 > remaining) throw new RangeError('Sketchlet document exceeds the sample limit')
  const packed = new Uint32Array(runs.length)
  let next = 0
  for (let i = 0; i < runs.length; i += 3) {
    const start = runs[i], length = runs[i + 1], alpha = runs[i + 2]
    if (!Number.isInteger(start) || start < next || start >= surface.width * surface.height ||
      !Number.isInteger(length) || length < 1 || start % surface.width + length > surface.width ||
      !Number.isInteger(alpha) || alpha < 1 || alpha > 255) throw new TypeError('Invalid Sketchlet fill span')
    packed[i] = start
    packed[i + 1] = length
    packed[i + 2] = alpha
    next = start + length
  }
  return { type: 'fill', color, opacity, runs: packed }
}

export function readDocument(value: unknown): {
  operations: PackedOperation[]
  sampleCount: number
  penCount: number
  brushCount: number
  fillCount: number
  areaCount: number
  tips: TipBudget
} {
  if (!isRecord(value) || (value.version !== 1 && value.version !== 2 && value.version !== 3 && value.version !== 4) || value.width !== surface.width
    || value.height !== surface.height) {
    throw new TypeError('Invalid Sketchlet document version or dimensions')
  }
  const table: BrushTip[] = []
  if (value.tips !== undefined) {
    if (value.version === 1 || !Array.isArray(value.tips) || value.tips.length > maxOperations) {
      throw new TypeError('Invalid Sketchlet brush tip table')
    }
    let bytes = 0
    for (const entry of value.tips) {
      const tip = readTip(entry)
      if (!tip) throw new TypeError('Invalid Sketchlet brush tip')
      bytes += tip.width * tip.height
      if (bytes > maxTipBytes) throw new RangeError('Sketchlet document exceeds the brush tip data limit')
      table.push(tip)
    }
  }
  const source = value.operations
  if (!Array.isArray(source)) throw new TypeError('Invalid Sketchlet operations')
  const count = source.length
  if (!Number.isInteger(count) || count < 0 || count > maxOperations) {
    throw new RangeError('Sketchlet document exceeds the operation limit')
  }

  const operations: PackedOperation[] = []
  let sampleCount = 0
  let penCount = 0
  let brushCount = 0
  let fillCount = 0
  let areaCount = 0
  const tips = new TipBudget()
  for (let index = 0; index < count; index++) {
    const entry: unknown = source[index]
    if (!isRecord(entry)) throw new TypeError('Invalid Sketchlet operation')
    switch (entry.type) {
      case 'stroke': {
        if (value.version === 1 && entry.brush !== undefined) {
          throw new TypeError('Studio brushes require a Sketchlet version 2 document')
        }
        const stroke = readStroke(entry, maxSamples - sampleCount, table)
        if (entry.fill !== undefined) {
          if (value.version < 3 || entry.fill !== true || stroke.tool !== 'pen' || stroke.used < 9
            || !stroke.brush || stroke.brush.tip) throw new TypeError('Invalid Sketchlet filled path')
          stroke.fill = true
          fillCount++
        }
        if (stroke.brush) brushCount++
        if (!tips.add(stroke.brush?.tip)) throw new RangeError('Sketchlet document exceeds the brush tip data limit')
        operations.push(stroke)
        sampleCount += stroke.used / 3
        if (stroke.tool === 'pen') penCount++
        break
      }
      case 'fill': {
        if (value.version !== 4) throw new TypeError('Area fill requires a Sketchlet version 4 document')
        const area = readArea(entry, maxSamples - sampleCount)
        operations.push(area)
        sampleCount += area.runs.length / 3
        areaCount++
        penCount++
        break
      }
      case 'clear':
        operations.push({ type: 'clear' })
        penCount = 0
        break
      default:
        throw new TypeError('Invalid Sketchlet operation')
    }
  }

  if (value.version === 2 && brushCount === 0) throw new TypeError('Sketchlet version 2 requires a studio brush stroke')
  if (value.version === 3 && !fillCount) throw new TypeError('Sketchlet version 3 requires a filled path')
  if (value.version === 4 && !areaCount) throw new TypeError('Sketchlet version 4 requires an area fill')
  return { operations, sampleCount, penCount, brushCount, fillCount, areaCount, tips }
}

export class TipTable {
  readonly tips: BrushTip[] = []
  readonly #indices = new Map<string, number>()

  index(tip: BrushTip) {
    const key = maskKey(tip)
    const previous = this.#indices.get(key)
    if (previous !== undefined) return previous
    const index = this.tips.push({ ...tip }) - 1
    this.#indices.set(key, index)
    return index
  }
}

export function snapshot(operation: PackedOperation, table: TipTable): Operation {
  if (operation.type === 'clear') return { type: 'clear' }

  if (operation.type === 'fill') return { ...operation, runs: Array.from(operation.runs) }
  const { tool, size, color, brush, samples, used } = operation
  const points: Sample[] = []
  for (let offset = 0; offset < used; offset += 3) {
    points.push([samples[offset], samples[offset + 1], samples[offset + 2]])
  }
  const stroke = { type: 'stroke' as const, tool, size, color, samples: points, ...(operation.fill && { fill: true as const }) }
  if (!brush) return stroke
  const { tip, ...settings } = brush
  return { ...stroke, brush: tip ? { ...settings, tip: table.index(tip) } : settings }
}
