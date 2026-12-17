import { detailDefaults, maxOperations, maxSamples, sizes, surface } from '../contract.js'
import type { AreaFill, RegionEdit, BrushSettings, BrushTip, Operation, Sample, Tool } from '../contract.js'
import { legacyCurveSamples } from './curves.js'
import { cloneDetail, inRange, readDetail, readMotion } from './detail.js'
import { LayerStack, readLayer } from './layers.js'
import type { LayerChange } from '../contract.js'

const maxTipBytes = 4 * 1024 * 1024
const base64Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

// A validated mask's width and byte count determine its height. Index by
// width first so repeated tips reuse the alpha string without concatenating it.
class TipMap<T> {
  readonly #widths: Map<string, T>[] = []
  forWidth(width: number) {
    return this.#widths[width] ??= new Map<string, T>()
  }
}

const tipFields = ['tip', 'textureTip', 'dualTip'] as const
const maxExtraTips = 15

function brushMasks(brush: BrushSettings): (BrushTip | undefined)[] {
  return [brush.tip, brush.textureTip, brush.dualTip, ...(brush.extraTips ?? [])]
}

export class TipBudget {
  readonly #masks = new TipMap<{ alpha: string, count: number }>()
  #bytes = 0

  addBrush(brush: BrushSettings | undefined): boolean {
    if (!brush) return true
    const masks = brushMasks(brush)
    for (let index = 0; index < masks.length; index++) {
      if (this.#add(masks[index])) continue
      for (let previous = 0; previous < index; previous++) this.#delete(masks[previous])
      return false
    }
    return true
  }

  deleteBrush(brush: BrushSettings | undefined): void {
    if (brush) for (const mask of brushMasks(brush)) this.#delete(mask)
  }

  #add(tip: BrushTip | undefined): boolean {
    if (!tip) return true
    const masks = this.#masks.forWidth(tip.width)
    const existing = masks.get(tip.alpha)
    if (existing) {
      // Retain one copy even when the document supplied separate strings for every stroke.
      tip.alpha = existing.alpha
      existing.count++
      return true
    }
    const bytes = tip.width * tip.height
    if (this.#bytes + bytes > maxTipBytes) return false
    masks.set(tip.alpha, { alpha: tip.alpha, count: 1 })
    this.#bytes += bytes
    return true
  }

  #delete(tip: BrushTip | undefined): void {
    if (!tip) return
    const masks = this.#masks.forWidth(tip.width)
    const mask = masks.get(tip.alpha)
    if (!mask) return
    if (mask.count === 1) {
      masks.delete(tip.alpha)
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
  clip?: Uint32Array
  layer?: number
  alphaLock?: true
  fill?: true
  type: 'stroke'
  samples: Float32Array
  /** Optional tilt, speed and azimuth triples at matching sample offsets. */
  motion?: Float32Array
  used: number
  pressureSensitive: boolean
}

export type PackedFill = Omit<AreaFill, 'runs'> & { runs: Uint32Array; alphaLock?: true }
export type PackedRegion = Omit<RegionEdit, 'runs'> & { runs: Uint32Array; alphaLock?: never }
export type Paint = PackedStroke | PackedFill | PackedRegion
export type PackedOperation = Paint | { type: 'clear'; layer?: number } | LayerChange

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function hexColor(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value)) {
    return value.toLowerCase()
  }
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

function resolveTip(value: unknown, table?: BrushTip[]): BrushTip | undefined {
  if (!table) return readTip(value)
  if (inRange(value, 0, table.length - 1) && Number.isInteger(value)) return table[value]
}

function readSettings(value: unknown, table?: BrushTip[]): BrushSettings | undefined {
  if (!isRecord(value)) return
  const { opacity, flow, hardness, spacing, roundness, angle, pressure, seed } = value
  if (!inRange(opacity, 1, 100) || !inRange(flow, 1, 100) || !inRange(hardness, 0, 100)
    || !inRange(spacing, 1, 500) || !inRange(roundness, 1, 100) || !inRange(angle, -180, 180)
    || typeof pressure !== 'boolean') return
  const settings: BrushSettings = { opacity, flow, hardness, spacing, roundness, angle, pressure }
  if (seed !== undefined) {
    if (!inRange(seed, 0, 0xffffffff) || !Number.isInteger(seed)) return
    settings.seed = seed
  }
  if (value.detail !== undefined) {
    const detail = readDetail(value.detail)
    if (!detail) return
    // Earlier v5 documents shared the size curve with pressure-sensitive
    // ink. With five-sample size curves, save a new stroke's independent
    // linear ink responses explicitly so a later load can distinguish them.
    if (detail.pressureCurve?.length === legacyCurveSamples) {
      const fallback = table ? detail.pressureCurve : detailDefaults.pressureCurve
      if (detail.opacityPressure) detail.opacityPressureCurve ??= [...fallback]
      if (detail.densityPressure) detail.densityPressureCurve ??= [...fallback]
    }
    settings.detail = detail
  }
  for (const field of tipFields) {
    const source = value[field]
    if (source === undefined) continue
    const tip = resolveTip(source, table)
    if (!tip) return
    settings[field] = tip
  }
  const { extraTips } = value
  if (extraTips !== undefined) {
    if (!settings.tip || !Array.isArray(extraTips) || !extraTips.length || extraTips.length > maxExtraTips) return
    settings.extraTips = []
    for (const source of extraTips) {
      const tip = resolveTip(source, table)
      if (!tip) return
      settings.extraTips.push(tip)
    }
  }
  return settings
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
  const settings = brush.brush
  if (!settings) return brush.tool === 'pen'
  const { detail } = settings
  return settings.pressure || !!(detail?.opacityPressure || detail?.densityPressure || detail?.thicknessPressure ||
    (detail?.textureEach && detail.texture && detail.texture !== 'none' && detail.texturePressure))
}

export function hasAdvancedStroke({ brush, motion }: PackedStroke): boolean {
  return !!(brush?.detail || brush?.textureTip || brush?.dualTip || brush?.extraTips || brush?.seed !== undefined || motion)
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
  const motion = value.motion === undefined ? undefined : readMotion(value.motion, samples.length)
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
    ...(motion && { motion }),
    used: samples.length,
    pressureSensitive: supportsPressure(brush) && variesPressure(min, max),
  }
}

function readArea(entry: Record<string, unknown>, remaining: number): PackedFill {
  const { runs, opacity } = entry
  const color = hexColor(entry.color)
  if (!color || !inRange(opacity, 1, 100)) {
    throw new TypeError('Invalid Sketchlet area fill')
  }
  return { type: 'fill', color, opacity, runs: readRuns(runs, remaining) }
}

function readRuns(runs: unknown, remaining: number) {
  if (!Array.isArray(runs) || !runs.length || runs.length % 3) throw new TypeError('Invalid Sketchlet coverage spans')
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
  return packed
}

function readQuad(value: unknown): NonNullable<RegionEdit['quad']> {
  if (!Array.isArray(value) || value.length !== 4) throw new TypeError('Invalid transform corners')
  const point = (p: unknown): [number, number] => {
    if (!Array.isArray(p) || p.length !== 2 || !inRange(p[0], -1e6, 1e6) || !inRange(p[1], -1e6, 1e6)) {
      throw new TypeError('Invalid transform point')
    }
    return [p[0], p[1]]
  }
  return [point(value[0]), point(value[1]), point(value[2]), point(value[3])]
}

export function readDocument(value: unknown): {
  stack: LayerStack
  operations: PackedOperation[]
  sampleCount: number
  regionCount: number
  brushCount: number
  fillCount: number
  areaCount: number
  advancedCount: number
  tips: TipBudget
} {
  if (!isRecord(value) || !inRange(value.version, 1, 7) || !Number.isInteger(value.version)
    || value.width !== surface.width || value.height !== surface.height) {
    throw new TypeError('Invalid Sketchlet document version or dimensions')
  }
  const table: BrushTip[] = []
  if (value.tips !== undefined) {
    const tipLimit = value.version >= 5 ? maxOperations * (tipFields.length + maxExtraTips) : maxOperations
    if (value.version === 1 || !Array.isArray(value.tips) || value.tips.length > tipLimit) {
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
  if (value.paper !== undefined && typeof value.paper !== 'boolean') throw new TypeError('Invalid Sketchlet paper')
  // Unmarked histories predate Paper. Preserve their layer indices on replay.
  const stack = new LayerStack(value.paper ?? count === 0)
  let sampleCount = 0
  let regionCount = 0
  let brushCount = 0
  let fillCount = 0
  let areaCount = 0
  let advancedCount = 0
  const tips = new TipBudget()
  for (let index = 0; index < count; index++) {
    const entry: unknown = source[index]
    if (!isRecord(entry)) throw new TypeError('Invalid Sketchlet operation')
    switch (entry.type) {
      case 'region': {
        const { action, quad } = entry
        if (value.version < 7 || (action !== 'transform' && action !== 'cut' && action !== 'copy' && action !== 'erase')
          || (action !== 'transform' && quad !== undefined)) throw new TypeError('Invalid selection edit')
        const runs = readRuns(entry.runs, maxSamples - sampleCount)
        operations.push({ type: 'region', action, runs, ...(action === 'transform' && { quad: readQuad(quad) }) })
        sampleCount += runs.length / 3
        regionCount++
        break
      }
      case 'layer':
        if (value.version < 6) throw new TypeError('Layers require Sketchlet version 6')
        operations.push(readLayer(entry))
        break
      case 'stroke': {
        if (value.version === 1 && entry.brush !== undefined) {
          throw new TypeError('Studio brushes require a Sketchlet version 2 document')
        }
        const stroke = readStroke(entry, maxSamples - sampleCount, table)
        if (entry.clip !== undefined) {
          if (value.version < 7) throw new TypeError('Selection clipping requires Sketchlet version 7')
          stroke.clip = readRuns(entry.clip, maxSamples - sampleCount - stroke.used / 3)
          sampleCount += stroke.clip.length / 3
          regionCount++
        }
        if (hasAdvancedStroke(stroke)) {
          if (value.version < 5) throw new TypeError('Advanced strokes require a Sketchlet version 5 document')
          advancedCount++
        }
        if (entry.fill !== undefined) {
          if (value.version < 3 || entry.fill !== true || stroke.tool !== 'pen' || stroke.used < 9
            || !stroke.brush || stroke.brush.tip) throw new TypeError('Invalid Sketchlet filled path')
          stroke.fill = true
          fillCount++
        }
        if (stroke.brush) brushCount++
        if (!tips.addBrush(stroke.brush)) throw new RangeError('Sketchlet document exceeds the brush tip data limit')
        operations.push(stroke)
        sampleCount += stroke.used / 3
        break
      }
      case 'fill': {
        if (value.version < 4) throw new TypeError('Area fill requires a Sketchlet version 4 document')
        const area = readArea(entry, maxSamples - sampleCount)
        operations.push(area)
        sampleCount += area.runs.length / 3
        areaCount++
        break
      }
      case 'clear':
        operations.push({ type: 'clear' })
        break
      default:
        throw new TypeError('Invalid Sketchlet operation')
    }
    const operation = operations[index]
    if (entry.layer !== undefined) {
      if (operation.type === 'layer' || value.version < 6 || typeof entry.layer !== 'number') throw new TypeError('Invalid Sketchlet layer reference')
      // Undo can return to a pre-layer document version, where explicit layer
      // references are invalid. Layer 1 is already the implicit target.
      if (entry.layer !== 1) operation.layer = entry.layer
    }
    if (!stack.apply(operation)) throw new TypeError('Invalid Sketchlet layer history')
  }

  if (value.version === 2 && brushCount === 0) throw new TypeError('Sketchlet version 2 requires a studio brush stroke')
  if (value.version === 3 && !fillCount) throw new TypeError('Sketchlet version 3 requires a filled path')
  if (value.version === 4 && !areaCount) throw new TypeError('Sketchlet version 4 requires an area fill')
  if (value.version === 5 && !advancedCount) throw new TypeError('Sketchlet version 5 requires an advanced brush stroke')
  if (value.version === 7 && !regionCount) {
    throw new TypeError('Sketchlet version 7 requires a selection edit')
  }
  if (value.version === 6 || (value.version === 7 && (stack.edited || value.activeLayer !== undefined))) {
    if ((!stack.edited && value.activeLayer !== 0) || typeof value.activeLayer !== 'number' || !stack.marks.has(value.activeLayer)) throw new TypeError('Invalid active Sketchlet layer')
    stack.active = value.activeLayer
  }
  return { operations, sampleCount, regionCount, brushCount, fillCount, areaCount, advancedCount, tips, stack }
}

export class TipTable {
  readonly tips: BrushTip[] = []
  readonly #indices = new TipMap<number>()

  index(tip: BrushTip) {
    const indices = this.#indices.forWidth(tip.width)
    const previous = indices.get(tip.alpha)
    if (previous !== undefined) return previous
    const index = this.tips.push({ ...tip }) - 1
    indices.set(tip.alpha, index)
    return index
  }
}

export function snapshot(operation: PackedOperation, table: TipTable): Operation {
  if (operation.type === 'clear' || operation.type === 'layer') return { ...operation }
  if (operation.type === 'region') return { ...operation, runs: Array.from(operation.runs),
    ...(operation.quad && { quad: readQuad(operation.quad) }) }
  const layer = operation.layer ? { layer: operation.layer } : {}
  if (operation.type === 'fill') return { type: 'fill', ...layer, color: operation.color, opacity: operation.opacity, runs: Array.from(operation.runs) }
  const { tool, size, color, brush, samples, used, motion } = operation
  const points: Sample[] = []
  for (let offset = 0; offset < used; offset += 3) {
    points.push([samples[offset], samples[offset + 1], samples[offset + 2]])
  }
  const stroke = {
    type: 'stroke' as const, ...layer, tool, size, color, samples: points,
    ...(operation.clip && { clip: Array.from(operation.clip) }),
    ...(operation.fill && { fill: true as const }),
    ...(motion && { motion: Array.from(motion.subarray(0, used)) }),
  }
  if (!brush) return stroke
  const { tip, textureTip, dualTip, extraTips, detail, ...settings } = brush
  return {
    ...stroke,
    brush: {
      ...settings,
      ...(detail && { detail: cloneDetail(detail) }),
      ...(tip && { tip: table.index(tip) }),
      ...(textureTip && { textureTip: table.index(textureTip) }),
      ...(dualTip && { dualTip: table.index(dualTip) }),
      ...(extraTips && { extraTips: extraTips.map(tip => table.index(tip)) }),
    },
  }
}
