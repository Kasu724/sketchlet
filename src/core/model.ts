import { maxOperations, maxSamples, sizes, surface } from '../contract.js'
import type { Operation, Sample, Tool } from '../contract.js'

export interface Brush {
  tool: Tool
  size: number
  color: string
}

export interface PackedStroke extends Brush {
  type: 'stroke'
  samples: Float32Array
  used: number
  pressureSensitive: boolean
}

export type PackedOperation = PackedStroke | { type: 'clear' }

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function hexColor(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value)) {
    return value.toLowerCase()
  }
}

export function readBrush(tool: unknown, size: unknown, value: unknown): Brush | undefined {
  const color = hexColor(value)
  if ((tool === 'pen' || tool === 'eraser') && typeof size === 'number' && color
    && Number.isInteger(size) && size >= sizes[tool].min && size <= sizes[tool].max) {
    return { tool, size, color }
  }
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

function readStroke(value: Record<string, unknown>, remainingSamples: number): PackedStroke {
  const brush = readBrush(value.tool, value.size, value.color)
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
    pressureSensitive: brush.tool === 'pen' && variesPressure(min, max),
  }
}

export function readDocument(value: unknown): {
  operations: PackedOperation[]
  sampleCount: number
  penCount: number
} {
  if (!isRecord(value) || value.version !== 1 || value.width !== surface.width
    || value.height !== surface.height) {
    throw new TypeError('Invalid Sketchlet version 1 document')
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
  for (let index = 0; index < count; index++) {
    const entry: unknown = source[index]
    if (!isRecord(entry)) throw new TypeError('Invalid Sketchlet operation')
    switch (entry.type) {
      case 'stroke': {
        const stroke = readStroke(entry, maxSamples - sampleCount)
        operations.push(stroke)
        sampleCount += stroke.used / 3
        if (stroke.tool === 'pen') penCount++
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

  return { operations, sampleCount, penCount }
}

export function snapshot(operation: PackedOperation): Operation {
  if (operation.type === 'clear') return { type: 'clear' }

  const { tool, size, color, samples, used } = operation
  const points: Sample[] = []
  for (let offset = 0; offset < used; offset += 3) {
    points.push([samples[offset], samples[offset + 1], samples[offset + 2]])
  }
  return { type: 'stroke', tool, size, color, samples: points }
}
