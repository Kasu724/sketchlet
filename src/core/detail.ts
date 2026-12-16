import { detailDefaults, surface } from '../contract.js'
import type { BrushDetail, BrushMotion } from '../contract.js'
import { legacyCurveSamples, maxCurvePoints } from './curves.js'

type DetailKey = keyof BrushDetail
type KeysOfType<T> = { [K in DetailKey]: typeof detailDefaults[K] extends T ? K : never }[DetailKey]

const choices: { [K in KeysOfType<string>]: readonly typeof detailDefaults[K][] } = {
  blend: ['source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn',
    'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity',
    'lighter', 'destination-out', 'destination-over', 'compare-density'],
  mixing: ['off', 'blend', 'running', 'blur'],
  aa: ['none', 'weak', 'medium', 'strong'],
  shape: ['round', 'square', 'diamond', 'material'],
  angleMode: ['fixed', 'direction', 'pen', 'random'],
  repeat: ['sequence', 'reverse', 'alternate', 'random'],
  texture: ['none', 'paper', 'canvas', 'noise', 'material'],
  textureMode: ['multiply', 'subtract', 'overlay', 'height'],
  dualMode: ['multiply', 'add', 'subtract', 'darken'],
  dualShape: ['round', 'square', 'diamond', 'material'],
  stabilizationMode: ['balanced', 'responsive', 'steady'],
}

const ranges: Partial<Record<KeysOfType<number>, readonly [number, number]>> = {
  sizeTiltMax: [100, 200], opacityTiltMax: [100, 200],
  angleRandom: [0, 180], particleAngle: [0, 180], particleSize: [1, 100], particles: [1, 32],
  textureScale: [10, 500], textureAngle: [-180, 180], textureBrightness: [-100, 100], textureContrast: [-100, 100],
  dualSize: [1, 300], dualAngle: [-180, 180], dualRoundness: [1, 100], dualFlow: [1, 100], dualSpacing: [1, 500],
  edge: [0, 20], areaScale: [-10, 10],
}

export function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function readCurve(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) return
  const length = value.length
  const legacy = length === legacyCurveSamples
  if (!legacy && (length < 4 || length > maxCurvePoints * 2 || length % 2 !== 0)) return
  const points: number[] = []
  let lastX = -1
  for (let index = 0; index < length; index++) {
    const point: unknown = value[index]
    if (!inRange(point, 0, 100)) return
    if (!legacy && index % 2 === 0) {
      if (point <= lastX) return
      lastX = point
    }
    points.push(point)
  }
  if (legacy || (points[0] === 0 && lastX === 100)) return points
}

function readOverride(key: DetailKey, value: unknown): unknown {
  const expected = detailDefaults[key]
  if (typeof expected === 'number') {
    const [min, max] = ranges[key as KeysOfType<number>] ?? [0, 100]
    return inRange(value, min, max) && (key !== 'particles' || Number.isInteger(value)) ? value : undefined
  }
  if (typeof expected === 'boolean') return typeof value === 'boolean' ? value : undefined
  if (typeof expected === 'string') {
    const options: readonly string[] = choices[key as KeysOfType<string>]
    return typeof value === 'string' && options.includes(value) ? value : undefined
  }
  return readCurve(value)
}

export function readDetail(value: unknown): BrushDetail | undefined {
  if (typeof value !== 'object' || value === null) return
  const prototype: unknown = Object.getPrototypeOf(value)
  if (prototype !== null && Object.getPrototypeOf(prototype) !== null) return
  const overrides = value as Record<string, unknown>
  const entries: [string, unknown][] = []
  for (const key of Reflect.ownKeys(overrides)) {
    if (typeof key !== 'string' || !Object.hasOwn(detailDefaults, key)) return
    const setting = readOverride(key as DetailKey, overrides[key])
    if (setting === undefined) return
    entries.push([key, setting])
  }
  return Object.fromEntries(entries)
}

export function cloneDetail(detail: BrushDetail): BrushDetail {
  const copy = { ...detail }
  for (const [key, value] of Object.entries(detail)) {
    if (Array.isArray(value)) Object.assign(copy, { [key]: [...value] })
  }
  return copy
}

export function usesMotion(detail: BrushDetail | undefined): boolean {
  return !!(detail?.sizeTilt || (detail?.sizeTiltMax ?? 100) > 100 || detail?.sizeSpeed ||
    detail?.opacityTilt || (detail?.opacityTiltMax ?? 100) > 100 || detail?.opacitySpeed ||
    detail?.densityTilt || detail?.densitySpeed || detail?.angleMode === 'pen')
}

export function writeLiveMotion(data: Float32Array, offset: number, motion?: BrushMotion): void {
  if (!motion) return
  data[offset] = inRange(motion.tilt, 0, 1) ? motion.tilt : 0
  data[offset + 1] = inRange(motion.speed, 0, 1) ? motion.speed : 0
  data[offset + 2] = inRange(motion.azimuth, -180, 180) ? motion.azimuth : 0
}

export function readMotion(value: unknown, length: number): Float32Array {
  if (!Array.isArray(value) || value.length !== length) throw new TypeError('Invalid Sketchlet stroke motion')
  const output = new Float32Array(length)
  for (let offset = 0; offset < length; offset += 3) {
    const tilt: unknown = value[offset]
    const speed: unknown = value[offset + 1]
    const azimuth: unknown = value[offset + 2]
    if (!inRange(tilt, 0, 1) || !inRange(speed, 0, 1) || !inRange(azimuth, -180, 180)) {
      throw new TypeError('Invalid Sketchlet stroke motion')
    }
    output[offset] = tilt
    output[offset + 1] = speed
    output[offset + 2] = azimuth
  }
  return output
}

export function correctStroke(samples: Float32Array, amount: number): void {
  if (!amount) return
  const strength = amount / 100 * 0.75
  let lastX = samples[0], lastY = samples[1]
  for (let offset = 3; offset + 3 < samples.length; offset += 3) {
    const x = samples[offset], y = samples[offset + 1]
    const nextX = samples[offset + 3], nextY = samples[offset + 4]
    const past = Math.hypot((x - lastX) * surface.width, (y - lastY) * surface.height)
    const future = Math.hypot((nextX - x) * surface.width, (nextY - y) * surface.height)
    if (past && future) {
      // Use the spacing of the input samples so an unevenly sampled straight line stays in place.
      const fraction = past / (past + future)
      samples[offset] = x + (lastX + (nextX - lastX) * fraction - x) * strength
      samples[offset + 1] = y + (lastY + (nextY - lastY) * fraction - y) * strength
    }
    lastX = x
    lastY = y
  }
}
