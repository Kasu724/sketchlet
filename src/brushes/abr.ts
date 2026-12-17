import type { BrushPreset, BrushTip } from '../contract.js'

const maxFileBytes = 32 * 1024 * 1024
const maxPresets = 64
const maxTipSide = 256
const maxSourceSide = 10000
const maxSourcePixels = 64 * 1024 * 1024
const maxDescriptorValues = 16000

class AbrReader {
  private readonly view: DataView
  private offset = 0

  constructor(private readonly data: Uint8Array) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  }

  get remaining(): number {
    return this.data.length - this.offset
  }

  skip(length: number): number {
    if (length > this.remaining) throw new Error('The Photoshop brush file is truncated.')
    const start = this.offset
    this.offset += length
    return start
  }

  bytes(length: number): Uint8Array {
    const start = this.skip(length)
    return this.data.subarray(start, this.offset)
  }

  u8() { return this.view.getUint8(this.skip(1)) }
  u16() { return this.view.getUint16(this.skip(2)) }
  i16() { return this.view.getInt16(this.skip(2)) }
  u32() { return this.view.getUint32(this.skip(4)) }
  i32() { return this.view.getInt32(this.skip(4)) }
  f32() { return this.view.getFloat32(this.skip(4)) }
  f64() { return this.view.getFloat64(this.skip(8)) }

  ascii(length: number): string {
    if (length > 1024) throw new Error('The Photoshop brush file has an invalid identifier.')
    return String.fromCharCode(...this.bytes(length))
  }

  unicode(): string {
    const data = this.bytes(this.u32() * 2)
    return new TextDecoder('utf-16be').decode(data.subarray(0, 2048)).replace(/\0+$/, '')
  }

  block(alignment = 1): AbrReader {
    const size = this.u32()
    const body = new AbrReader(this.bytes(size))
    this.skip((alignment - size % alignment) % alignment)
    return body
  }

  // ABR archives can have end padding, and some writers omit padding between sections.
  alignSection(): void {
    const padded = Math.min(this.remaining, (4 - this.offset % 4) % 4)
    for (let index = 0; index < padded && this.data[this.offset] === 0; index++) this.skip(1)
  }
}

class UnsupportedAbr extends Error {}

function countPresets(count: number): void {
  if (count > maxPresets) throw new Error('A Photoshop brush file can import up to 64 presets.')
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function nameOf(value: string): string {
  return Array.from(value, (character) => {
    const code = character.charCodeAt(0)
    return code < 32 || code === 127 ? '' : character
  }).join('').trim().slice(0, 120)
}

function preset(name: string, size: number, tip?: BrushTip): BrushPreset {
  return {
    name, size: clamp(size, 0.7, 2000), opacity: 100, flow: 100, hardness: 100,
    spacing: 25, roundness: 100, angle: 0, pressure: true, ...(tip && { tip }),
  }
}

function unpackRow(source: Uint8Array, row: Uint8Array): void {
  let offset = 0
  let written = 0
  while (offset < source.length) {
    const command = source[offset++]
    if (command === 128) continue
    const literal = command < 128
    const count = literal ? command + 1 : 257 - command
    if (written + count > row.length || offset + (literal ? count : 1) > source.length) {
      throw new Error('The Photoshop brush has an invalid PackBits row.')
    }
    if (literal) {
      row.set(source.subarray(offset, offset + count), written)
      offset += count
    } else {
      row.fill(source[offset++], written, written + count)
    }
    written += count
  }
  if (written !== row.length) throw new Error('The Photoshop brush has an incomplete PackBits row.')
}

function encodeAlpha(alpha: Uint8Array): string {
  let chars = ''
  for (let offset = 0; offset < alpha.length; offset += 4096) {
    chars += String.fromCharCode(...alpha.subarray(offset, offset + 4096))
  }
  return btoa(chars)
}

interface SourceBudget { remaining: number }

function readBitmap(reader: AbrReader, budget: SourceBudget): { size: number; tip: BrushTip } {
  const top = reader.i32()
  const left = reader.i32()
  const height = reader.i32() - top
  const width = reader.i32() - left
  if (width < 1 || height < 1 || width > maxSourceSide || height > maxSourceSide) {
    throw new Error('The Photoshop brush has invalid or oversized tip dimensions.')
  }

  const depth = reader.u16()
  const compression = reader.u8()
  if (depth !== 8 && depth !== 16) throw new UnsupportedAbr(`Unsupported Photoshop brush bit depth (${depth}).`)
  if (compression !== 0 && compression !== 1) {
    throw new UnsupportedAbr(`Unsupported Photoshop brush compression (${compression}).`)
  }

  budget.remaining -= width * height
  if (budget.remaining < 0) throw new Error('The Photoshop brush file exceeds the decoded tip limit.')
  const pixelBytes = depth / 8
  const rowSize = width * pixelBytes
  const raw = compression === 0 ? reader.bytes(rowSize * height) : undefined
  const packedRow = raw ? undefined : new Uint8Array(rowSize)
  const lengths = raw ? undefined : new AbrReader(reader.bytes(2 * height))
  const size = Math.max(width, height)
  const scale = Math.min(1, maxTipSide / size)
  const tipWidth = Math.max(1, Math.round(width * scale))
  const tipHeight = Math.max(1, Math.round(height * scale))
  const sums = new Float64Array(tipWidth * tipHeight)
  const counts = new Uint32Array(sums.length)
  const columns = Uint16Array.from({ length: width }, (_, x) => Math.floor(x * tipWidth / width))
  let largest = 0
  for (let y = 0; y < height; y++) {
    let row = raw?.subarray(y * rowSize, (y + 1) * rowSize)
    if (lengths && packedRow) {
      unpackRow(reader.bytes(lengths.u16()), packedRow)
      row = packedRow
    }
    if (!row) throw new Error('The Photoshop brush has no sampled pixels.')
    const base = Math.floor(y * tipHeight / height) * tipWidth
    for (let x = 0; x < width; x++) {
      const offset = x * pixelBytes
      const alpha = depth === 8 ? row[offset] : (row[offset] << 8) | row[offset + 1]
      const index = base + columns[x]
      sums[index] += alpha
      counts[index]++
      largest = Math.max(largest, alpha)
    }
  }

  // Photoshop stores most 16-bit alpha values on a 0–32768 scale.
  const alphaScale = depth === 8 ? 1 : 255 / (largest > 32768 ? 65535 : 32768)
  const alpha = Uint8Array.from(sums, (sum, index) => Math.round(sum / counts[index] * alphaScale))
  return { size, tip: { width: tipWidth, height: tipHeight, alpha: encodeAlpha(alpha) } }
}

function fallbackName(name: string, index: number): string {
  return `${name} ${index + 1}`
}

function readLegacy(reader: AbrReader, version: number, name: string, budget: SourceBudget): BrushPreset[] {
  const count = reader.u16()
  countPresets(count)
  const brushes: BrushPreset[] = []
  let unsupported: UnsupportedAbr | undefined
  for (let index = 0; index < count; index++) {
    const type = reader.u16()
    const body = reader.block()
    if (type !== 1 && type !== 2) {
      unsupported = new UnsupportedAbr(`Unsupported Photoshop brush type (${type}).`)
      continue
    }
    body.skip(4)
    const spacing = clamp(body.u16() || 25, 1, 500)
    const fallback = fallbackName(name, index)
    try {
      if (type === 1) {
        const settings = preset(fallback, body.u16())
        settings.roundness = clamp(body.u16(), 1, 100)
        settings.angle = clamp(body.i16(), -180, 180)
        settings.hardness = clamp(body.u16(), 0, 100)
        brushes.push({ ...settings, spacing })
      } else {
        const sampleName = version === 2 ? nameOf(body.unicode()) : ''
        body.skip(9) // Anti-alias flag and 16-bit bounds, followed by the 32-bit bounds.
        const { size, tip } = readBitmap(body, budget)
        brushes.push({ ...preset(sampleName || fallback, size, tip), spacing })
      }
    } catch (error) {
      if (!(error instanceof UnsupportedAbr)) throw error
      unsupported = error
    }
  }
  if (!brushes.length && unsupported) throw unsupported
  return brushes
}

type DescriptorValue = string | number | boolean | Descriptor | DescriptorValue[] | undefined
interface Descriptor {
  classId: string
  fields: Map<string, DescriptorValue>
}
interface DescriptorBudget { remaining: number }

function descriptorId(reader: AbrReader): string {
  return reader.ascii(reader.u32() || 4)
}

function readDescriptor(reader: AbrReader, budget: DescriptorBudget, depth = 0): Descriptor {
  reader.skip(reader.u32() * 2) // Unicode display name for the descriptor class.
  const classId = descriptorId(reader)
  const count = reader.u32()
  if (count > budget.remaining) throw new Error('The Photoshop brush metadata exceeds the entry limit.')
  const fields = new Map<string, DescriptorValue>()
  for (let index = 0; index < count; index++) {
    const key = descriptorId(reader)
    fields.set(key, readValue(reader, budget, depth))
  }
  return { classId, fields }
}

function readValue(reader: AbrReader, budget: DescriptorBudget, depth: number): DescriptorValue {
  if (depth > 20 || --budget.remaining < 0) throw new Error('The Photoshop brush metadata exceeds the entry limit.')
  const type = reader.ascii(4)
  switch (type) {
    case 'Objc':
    case 'GlbO': return readDescriptor(reader, budget, depth + 1)
    case 'VlLs': {
      const count = reader.u32()
      if (count > budget.remaining) throw new Error('The Photoshop brush metadata exceeds the entry limit.')
      const values: DescriptorValue[] = []
      for (let index = 0; index < count; index++) values.push(readValue(reader, budget, depth + 1))
      return values
    }
    case 'UntF':
      reader.skip(4)
      return reader.f64()
    case 'UnFl':
      reader.skip(4)
      return reader.f32()
    case 'doub': return reader.f64()
    case 'long': return reader.i32()
    case 'bool': return reader.u8() !== 0
    case 'TEXT': return reader.unicode()
    case 'enum':
      descriptorId(reader)
      return descriptorId(reader)
    case 'comp':
      reader.skip(8)
      return
    case 'tdta':
    case 'alis':
    case 'Pth ':
      reader.skip(reader.u32())
      return
    case 'GlbC':
    case 'type':
      reader.skip(reader.u32() * 2)
      descriptorId(reader)
      return
    default: throw new UnsupportedAbr('Unsupported Photoshop brush descriptor encoding.')
  }
}

function objectOf(value: DescriptorValue): Descriptor | undefined {
  if (typeof value === 'object' && !Array.isArray(value)) return value
}

function textOf(value: DescriptorValue): string {
  return typeof value === 'string' ? value : ''
}

function numberOf(value: DescriptorValue, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback
}

function usesPenPressure(value: DescriptorValue): boolean {
  return objectOf(value)?.fields.get('bVTy') === 2
}

type BrushBitmap = ReturnType<typeof readBitmap>

function fromDescriptor(entry: DescriptorValue, samples: Map<string, BrushBitmap>, fallback: string): BrushPreset | undefined {
  const fields = objectOf(entry)?.fields
  const shape = objectOf(fields?.get('Brsh'))
  if (!fields || !shape) return
  const geometry = shape.fields
  const image = shape.classId === 'sampledBrush' ? samples.get(textOf(geometry.get('sampledData')).toLowerCase()) : undefined
  if (!image && shape.classId !== 'computedBrush') return

  const name = nameOf(textOf(fields.get('Nm  '))) || nameOf(textOf(geometry.get('Nm  '))) || fallback
  const size = numberOf(geometry.get('Dmtr'), clamp(image?.size ?? 25, 0.7, 2000), 0.7, 2000)
  const settings = preset(name, size, image?.tip)
  settings.hardness = numberOf(geometry.get('Hrdn'), settings.hardness, 0, 100)
  settings.roundness = numberOf(geometry.get('Rndn'), settings.roundness, 1, 100)
  settings.angle = numberOf(geometry.get('Angl'), settings.angle, -180, 180)
  settings.spacing = numberOf(geometry.get('Spcn') ?? fields.get('Spcn'), settings.spacing, 1, 500)

  const tools = objectOf(fields.get('toolOptions'))?.fields
  settings.opacity = numberOf(tools?.get('Opct') ?? fields.get('Opct'), settings.opacity, 1, 100)
  settings.flow = numberOf(tools?.get('flow') ?? fields.get('flow'), settings.flow, 1, 100)
  const tipDynamics = fields.get('useTipDynamics') === true
  const paintDynamics = fields.get('usePaintDynamics') === true
  settings.pressure = tools?.get('usePressureOverridesSize') === true ||
    usesPenPressure(tools?.get('szVr')) || (tipDynamics && usesPenPressure(fields.get('szVr')))
  const opacityPressure = tools?.get('usePressureOverridesOpacity') === true ||
    usesPenPressure(tools?.get('opVr')) || (paintDynamics && usesPenPressure(fields.get('opVr')))
  const flowPressure = usesPenPressure(tools?.get('prVr')) || (paintDynamics && usesPenPressure(fields.get('prVr')))
  if (opacityPressure || flowPressure) {
    settings.detail = {
      ...(opacityPressure && { opacityPressure: 100 }),
      ...(flowPressure && { densityPressure: 100 }),
    }
  }
  return settings
}

function readModern(reader: AbrReader, name: string, budget: SourceBudget): BrushPreset[] {
  const subversion = reader.u16()
  if (subversion !== 1 && subversion !== 2) {
    throw new UnsupportedAbr(`Unsupported Photoshop brush subversion (${subversion}).`)
  }
  const bitmaps: BrushBitmap[] = []
  const samples = new Map<string, BrushBitmap>()
  const descriptors: DescriptorValue[] = []
  const descriptorBudget = { remaining: maxDescriptorValues }
  let sampleCount = 0
  let unsupported: UnsupportedAbr | undefined
  while (reader.remaining > 0) {
    if (reader.ascii(4) !== '8BIM') throw new Error('Invalid Photoshop brush section signature.')
    const kind = reader.ascii(4)
    const section = reader.block()
    reader.alignSection()

    if (kind === 'samp') {
      while (section.remaining > 0) {
        if (++sampleCount > maxPresets * 2) throw new Error('The Photoshop brush file exceeds the sampled tip limit.')
        const body = section.block(4)
        const id = body.ascii(body.u8()).toLowerCase()
        body.skip(subversion === 1 ? 10 : 264)
        try {
          const image = readBitmap(body, budget)
          bitmaps.push(image)
          if (id !== '') samples.set(id, image)
        } catch (error) {
          if (!(error instanceof UnsupportedAbr)) throw error
          unsupported = error
        }
      }
    } else if (kind === 'desc' && section.remaining > 0) {
      try {
        if (section.u32() !== 16) throw new UnsupportedAbr('Unsupported Photoshop brush descriptor version.')
        const entries = readDescriptor(section, descriptorBudget).fields.get('Brsh')
        if (Array.isArray(entries)) {
          countPresets(descriptors.length + entries.length)
          descriptors.push(...entries)
        }
      } catch (error) {
        if (!(error instanceof UnsupportedAbr)) throw error
        unsupported = error
      }
    }
  }

  const brushes = descriptors.flatMap((entry, index) => {
    const brush = fromDescriptor(entry, samples, fallbackName(name, index))
    return brush ? [brush] : []
  })
  if (brushes.length) return brushes
  if (bitmaps.length) {
    countPresets(bitmaps.length)
    return bitmaps.map(({ size, tip }, index) => preset(fallbackName(name, index), size, tip))
  }
  if (unsupported) throw unsupported
  if (descriptors.length) throw new UnsupportedAbr('This Photoshop brush file has no supported brush presets or sampled tips.')
  return []
}

export async function readAbr(data: Uint8Array, name: string): Promise<BrushPreset[]> {
  if (data.byteLength > maxFileBytes) throw new Error('Photoshop brush files must be 32 MiB or smaller.')
  const reader = new AbrReader(data)
  const version = reader.u16()
  const baseName = nameOf(name) || 'Photoshop brush'
  const budget = { remaining: maxSourcePixels }
  let brushes: BrushPreset[]
  if (version === 1 || version === 2) {
    brushes = readLegacy(reader, version, baseName, budget)
  } else if ([6, 7, 9, 10].includes(version)) {
    brushes = readModern(reader, baseName, budget)
  } else {
    throw new UnsupportedAbr(`Unsupported Photoshop brush version (${version}).`)
  }
  if (!brushes.length) throw new Error('This Photoshop brush file contains no importable brushes.')
  return brushes
}
