import type { BrushPreset, BrushTip } from '../contract.js'
import { automaticSpacing, clamp, numeric, pixels, readSutDetail, signedAngle, sutDetailFields } from './sut-detail.js'
import type { SutValue } from './sut-detail.js'

const fileLimit = 32 * 1024 * 1024
const rowLimit = 1024
const serialWidths = [0, 1, 2, 3, 4, 6, 8, 8, 0, 0]
const presetLimit = 64
const tipLimit = 16
const referenceLimit = 64
const materialDecodeLimit = 96
const materialPixelLimit = 24_000_000
const utf8 = new TextDecoder('utf-8')
const utf16le = new TextDecoder('utf-16le')
const pngMagic = [137, 80, 78, 71, 13, 10, 26, 10]

type Row = Map<string, SutValue>
interface RecordValues {
  values: SutValue[]
  id: number
}
interface Column {
  name: string
  rowId: boolean
}

class MaterialLimit extends Error {
  constructor() { super('This file reaches Sketchlet’s brush material decoding limit.') }
}

function invalid(): never {
  throw new Error('The Clip Studio Paint brush database is damaged or unsupported.')
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

function hasSignature(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte)
}

class Cursor {
  constructor(readonly bytes: Uint8Array, public offset = 0) {}

  skip(length: number): number {
    if (!Number.isSafeInteger(length) || length < 0 || this.offset + length > this.bytes.length) invalid()
    const start = this.offset
    this.offset += length
    return start
  }

  take(length: number): Uint8Array {
    return this.bytes.subarray(this.skip(length), this.offset)
  }

  varint(): number {
    let value = 0
    for (let i = 0; i < 8; i++) {
      const byte = this.bytes[this.skip(1)]
      value = value * 128 + (byte & 0x7f)
      if (byte < 128) return value
    }
    return value * 256 + this.bytes[this.skip(1)]
  }
}

function serialLength(type: number): number {
  if (!Number.isSafeInteger(type) || type === 10 || type === 11) invalid()
  return type < 10 ? serialWidths[type] : Math.floor((type - 12) / 2)
}

function serialValue(type: number, bytes: Uint8Array, decoder: TextDecoder): SutValue {
  if (type === 0) return null
  if (type >= 12) return type % 2 ? decoder.decode(bytes) : bytes
  if (type === 7) return viewOf(bytes).getFloat64(0)
  if (type === 8 || type === 9) return type - 8
  let value = bytes[0] & 0x80 ? -1 : 0
  for (const byte of bytes) value = value * 256 + byte
  return value
}

// Only the column order from sqlite_schema is needed. SQL from the file is never executed.
function readColumns(sql: string): Column[] {
  if (sql.length > 128 * 1024 || /\bWITHOUT\s+ROWID\s*;?\s*$/i.test(sql)) invalid()
  const tokens = sql.match(/--[^\r\n]*|\/\*[\s\S]*?\*\/|"(?:""|[^"])*"|'(?:''|[^'])*'|`(?:``|[^`])*`|\[[^\]]*\]|[^\s(),]+|[(),]/g) ?? []
  let depth = 0
  let column: string[] = []
  const columns: Column[] = []
  function saveColumn() {
    const [identifier, type] = column
    if (identifier && !/^(constraint|primary|unique|check|foreign)$/i.test(identifier)) {
      const quoted = /^["'`[]/.test(identifier)
      const name = (quoted ? identifier.slice(1, -1) : identifier).toLowerCase()
      const constraints = column.slice(2).join(' ')
      columns.push({
        name,
        rowId: /^integer$/i.test(type) && /\bPRIMARY KEY\b/i.test(constraints) &&
          !/\bPRIMARY KEY DESC\b/i.test(constraints),
      })
    }
    column = []
  }
  for (const token of tokens) {
    if (token.startsWith('--') || token.startsWith('/*')) continue
    if (token === '(') {
      depth++
    } else if (token === ')') {
      if (--depth === 0) {
        saveColumn()
        return columns
      }
    } else if (depth === 1) {
      if (token === ',') saveColumn()
      else column.push(token)
    }
  }
  return invalid()
}

// SQLite file format, table b-trees and overflow pages: https://sqlite.org/fileformat2.html
class SutDatabase {
  private readonly pageSize: number
  private readonly usableSize: number
  private readonly decoder: TextDecoder
  private readonly usedPages = new Set<number>()
  private readonly tables = new Map<string, { page: number; sql: string }>()

  constructor(private readonly data: Uint8Array) {
    if (data.length < 100 || !hasSignature(data, [83, 81, 76, 105, 116, 101, 32, 102, 111, 114, 109, 97, 116, 32, 51, 0])) {
      throw new Error('This file is not a Clip Studio Paint .sut brush database.')
    }
    const header = viewOf(data)
    const size = header.getUint16(16)
    this.pageSize = size === 1 ? 65536 : size
    this.usableSize = this.pageSize - data[20]
    if (this.usableSize < 480 || (this.pageSize & (this.pageSize - 1)) !== 0 || data.length % this.pageSize !== 0) invalid()
    const encoding = header.getUint32(56)
    if (encoding < 1 || encoding > 3) invalid()
    this.decoder = [utf8, utf16le, new TextDecoder('utf-16be')][encoding - 1]
    for (const { values } of this.records(1, (index) => index !== 2)) {
      const [type, name, , page, sql] = values
      if (type === 'table' && typeof name === 'string' && typeof page === 'number' && page > 0 && typeof sql === 'string') {
        this.tables.set(name.toLowerCase(), { page, sql })
      }
    }
  }

  table(name: string, fields: string[]): Row[] {
    const table = this.tables.get(name)
    if (!table) return []
    const columns = readColumns(table.sql)
    const selected = new Set(fields)
    const rows: Row[] = []
    for (const record of this.records(table.page, (index) => selected.has(columns[index]?.name))) {
      const row: Row = new Map()
      for (let index = 0; index < columns.length; index++) {
        const { name, rowId } = columns[index]
        if (!selected.has(name)) continue
        const value = record.values[index]
        row.set(name, value ?? (rowId && Number.isSafeInteger(record.id) ? record.id : null))
      }
      rows.push(row)
    }
    return rows
  }

  private page(pageNumber: number): Uint8Array {
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber * this.pageSize > this.data.length ||
      this.usedPages.has(pageNumber)) invalid()
    this.usedPages.add(pageNumber)
    const offset = (pageNumber - 1) * this.pageSize
    return this.data.subarray(offset, offset + this.usableSize)
  }

  private *records(root: number, select: (index: number) => boolean): Generator<RecordValues> {
    const pending = [root]
    let rows = 0
    while (pending.length) {
      const pageNumber = pending.pop()!
      const page = this.page(pageNumber)
      const header = pageNumber === 1 ? 100 : 0
      const type = page[header]
      if (type !== 0x05 && type !== 0x0d) invalid()
      const leaf = type === 0x0d
      const pageView = viewOf(page)
      const count = pageView.getUint16(header + 3)
      const cells = header + (leaf ? 8 : 12)
      if (cells + count * 2 > page.length) invalid()
      if (!leaf) {
        if (pending.length + count + 1 > this.data.length / this.pageSize) invalid()
        pending.push(pageView.getUint32(header + 8))
        for (let i = count - 1; i >= 0; i--) {
          const offset = pageView.getUint16(cells + 2 * i)
          if (offset < cells + 2 * count || offset + 4 > page.length) invalid()
          pending.push(pageView.getUint32(offset))
        }
        continue
      }
      // Visit leaves in table row order.
      for (let i = 0; i < count; i++) {
        const offset = pageView.getUint16(cells + 2 * i)
        if (offset < cells + 2 * count || offset + 4 > page.length) invalid()
        if (++rows > rowLimit) invalid()
        const cursor = new Cursor(page, offset)
        const size = cursor.varint()
        const id = cursor.varint()
        const payload = this.payload(cursor, size)
        const record = new Cursor(payload)
        const headerLength = record.varint()
        if (headerLength < record.offset || headerLength > payload.length || headerLength > 8192) invalid()
        const fields = new Cursor(payload.subarray(0, headerLength), record.offset)
        record.offset = headerLength
        const values: SutValue[] = []
        while (fields.offset < headerLength) {
          if (values.length >= 2048) invalid()
          const type = fields.varint()
          const length = serialLength(type)
          if (select(values.length)) values.push(serialValue(type, record.take(length), this.decoder))
          else {
            record.skip(length)
            values.push(null)
          }
        }
        if (record.offset !== payload.length) invalid()
        yield { id, values }
      }
    }
  }

  private payload(cursor: Cursor, size: number): Uint8Array {
    if (!Number.isSafeInteger(size) || size > this.data.length) invalid()
    const usable = this.usableSize
    const maximum = usable - 35
    if (size <= maximum) return cursor.take(size)

    // Large payloads keep a prefix in the cell, then continue through overflow pages.
    const minimum = Math.floor((usable - 12) * 32 / 255) - 23
    const candidate = minimum + (size - minimum) % (usable - 4)
    const local = cursor.take(candidate <= maximum ? candidate : minimum)
    let next = viewOf(cursor.take(4)).getUint32(0)
    const result = new Uint8Array(size)
    result.set(local)
    let offset = local.length
    while (offset < size) {
      const overflow = this.page(next)
      const count = Math.min(usable - 4, size - offset)
      result.set(overflow.subarray(4, 4 + count), offset)
      offset += count
      next = viewOf(overflow).getUint32(0)
    }
    if (next !== 0) invalid()
    return result
  }
}

function text(row: Row, name: string): string {
  const value = row.get(name)
  return typeof value === 'string' ? value : ''
}

function materialPaths(value: SutValue | undefined): { paths: string[]; count: number } {
  const paths: string[] = []
  if (!(value instanceof Uint8Array) || value.length < 8) return { paths, count: 0 }
  const view = viewOf(value)
  const count = view.getUint32(4)
  let offset = view.getUint32(0)
  if (offset < 8) return { paths, count }
  for (let item = 0; item < Math.min(count, referenceLimit) && offset <= value.length - 8; item++) {
    const itemSize = view.getUint32(offset)
    const pathSize = view.getUint32(offset + 4)
    if (itemSize < 8 || itemSize > value.length - offset) break
    if (pathSize > 0 && pathSize % 2 === 0 && pathSize <= Math.min(itemSize - 8, 4096)) {
      const path = utf16le.decode(value.subarray(offset + 8, offset + 8 + pathSize)).replace(/\0+$/, '')
      if (path) paths.push(path)
    }
    offset += itemSize
  }
  return { paths, count }
}

function findThumbnail(data: Uint8Array): Uint8Array | undefined {
  // Embedded CSP materials are tar archives. Only open the identified PNG in memory.
  for (let offset = 0; offset + 512 <= data.length;) {
    const header = data.subarray(offset, offset + 512)
    const name = utf8.decode(header.subarray(0, 100)).split('\0', 1)[0].replaceAll('\\', '/')
    if (!name) return
    const octal = utf8.decode(header.subarray(124, 136)).replace(/\0.*$/, '').trim()
    if (!/^[0-7]+$/.test(octal)) return
    const size = Number.parseInt(octal, 8)
    offset += 512
    if (size > data.length - offset) return
    if ((header[156] === 0 || header[156] === 48) && /(?:^|\/)thumbnail\/thumbnail\.png$/i.test(name)) {
      return data.subarray(offset, offset + size)
    }
    offset += Math.ceil(size / 512) * 512
  }
}

async function readTip(
  png: Uint8Array, texture: boolean, flipX: boolean, flipY: boolean, reserve: (pixels: number) => void,
): Promise<BrushTip> {
  if (png.length < 33 || !hasSignature(png, pngMagic) ||
    utf8.decode(png.subarray(12, 16)) !== 'IHDR') {
    throw new Error('The embedded Clip Studio Paint brush tip is not a supported PNG.')
  }
  const view = viewOf(png)
  const sourceWidth = view.getUint32(16)
  const sourceHeight = view.getUint32(20)
  if (!sourceWidth || !sourceHeight || sourceWidth > 4096 || sourceHeight > 4096 || sourceWidth * sourceHeight > 4_000_000) {
    throw new Error('The embedded Clip Studio Paint brush tip is too large or has invalid dimensions.')
  }
  const scale = Math.min(1, 256 / Math.max(sourceWidth, sourceHeight))
  const width = Math.max(1, Math.round(sourceWidth * scale))
  const height = Math.max(1, Math.round(sourceHeight * scale))
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    throw new Error('This browser cannot decode the embedded Clip Studio Paint brush tip.')
  }
  reserve(sourceWidth * sourceHeight)

  try {
    const image = await createImageBitmap(new Blob([Uint8Array.from(png)], { type: 'image/png' }), {
      resizeWidth: width, resizeHeight: height, resizeQuality: 'high',
    })
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) {
      image.close()
      throw new Error('Missing canvas context')
    }
    try {
      context.translate(flipX ? width : 0, flipY ? height : 0)
      context.scale(flipX ? -1 : 1, flipY ? -1 : 1)
      context.drawImage(image, 0, 0, width, height)
    } finally {
      image.close()
    }
    const { data } = context.getImageData(0, 0, width, height)
    const useTransparency = !texture && data.some((byte, index) => index % 4 === 3 && byte !== 255)
    let alpha = ''
    let hasInk = false
    for (let i = 0; i < data.length; i += 4) {
      const ink = 255 - (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
      const value = useTransparency ? data[i + 3] : Math.round(ink * data[i + 3] / 255)
      hasInk ||= value > 0
      alpha += String.fromCharCode(value)
    }
    if (!hasInk) throw new Error('Empty brush tip')
    return { width, height, alpha: btoa(alpha) }
  } catch {
    throw new Error('The browser could not decode the embedded Clip Studio Paint brush tip.')
  }
}

const nodeFields = ['nodename', 'nodevariantid', 'nodeinitvariantid']
const variantFields = [
  'variantid', 'brushsize', 'brushsizeunit', 'opacity', 'brushflow', 'brushhardness',
  'brushinterval', 'brushautointervaltype', 'brushthickness', 'brushverticalthicknes',
  'brushrotation', 'brushusepatternimage', 'brushpatternimagearray',
  'brushpatternreversehorizontal', 'brushpatternreversevertical',
  ...sutDetailFields,
]

function quarterTurn(tip: BrushTip): BrushTip {
  const source = atob(tip.alpha)
  let rotated = ''
  for (let x = 0; x < tip.width; x++) {
    for (let y = tip.height - 1; y >= 0; y--) rotated += source[y * tip.width + x]
  }
  return { width: tip.height, height: tip.width, alpha: btoa(rotated) }
}

/** Reads CSP brush settings and embedded brush tip and texture previews. */
export async function readSut(data: Uint8Array, name: string): Promise<BrushPreset[]> {
  if (data.byteLength > fileLimit) throw new Error('Clip Studio Paint brush files must be 32 MiB or smaller.')
  const database = new SutDatabase(data)
  const nodes = database.table('node', nodeFields)
  const variants = new Map(database.table('variant', variantFields).map((row) => [row.get('variantid'), row]))
  const brushes: BrushPreset[] = []
  let materials: Map<string, Uint8Array> | undefined
  let remainingDecodes = materialDecodeLimit
  let remainingPixels = materialPixelLimit
  const decoded = new Map<string, BrushTip | Error>()
  const rotatedTips = new WeakMap<BrushTip, BrushTip>()
  function rotateTip(tip: BrushTip): BrushTip {
    let result = rotatedTips.get(tip)
    if (!result) {
      result = quarterTurn(tip)
      rotatedTips.set(tip, result)
    }
    return result
  }
  function reserveMaterial(pixels: number): void {
    if (!remainingDecodes || remainingPixels < pixels) throw new MaterialLimit()
    remainingDecodes--
    remainingPixels -= pixels
  }
  async function readMaterial(path: string, texture: boolean, flipX: boolean, flipY: boolean): Promise<BrushTip | undefined> {
    if (!materials) {
      const thumbnails = new Map<string, Uint8Array>()
      for (const row of database.table('materialfile', ['originalpath', 'filedata'])) {
        const archive = row.get('filedata')
        const thumbnail = archive instanceof Uint8Array && findThumbnail(archive)
        if (thumbnail) thumbnails.set(text(row, 'originalpath'), thumbnail)
      }
      materials = thumbnails
    }
    const key = JSON.stringify([path, texture, flipX, flipY])
    const cached = decoded.get(key)
    if (cached instanceof Error) throw cached
    if (cached) return cached
    const thumbnail = materials.get(path)
    if (!thumbnail) return
    try {
      const tip = await readTip(thumbnail, texture, flipX, flipY, reserveMaterial)
      decoded.set(key, tip)
      return tip
    } catch (error) {
      const failure = error instanceof Error ? error : new Error('The CSP material could not be decoded.')
      decoded.set(key, failure)
      throw failure
    }
  }
  async function readMaterials(
    paths: string[], limit: number, texture = false, flipX = false, flipY = false,
  ): Promise<{ tips: BrushTip[]; unavailable: boolean; limited: boolean; failure?: Error }> {
    const tips: BrushTip[] = []
    let unavailable = false
    let limited = false
    let failure: Error | undefined
    for (const path of paths) {
      if (tips.length === limit) break
      try {
        const tip = await readMaterial(path, texture, flipX, flipY)
        if (tip) tips.push(tip)
        else unavailable = true
      } catch (error) {
        if (error instanceof MaterialLimit) limited = true
        else {
          unavailable = true
          if (error instanceof Error) failure = error
        }
      }
    }
    return { tips, unavailable, limited, failure }
  }

  for (const node of nodes) {
    const id = numeric(node, 'nodevariantid', 0)
    const initialId = numeric(node, 'nodeinitvariantid', 0)
    const variant = (id && variants.get(id)) || (initialId && variants.get(initialId))
    if (!variant || !Number.isFinite(numeric(variant, 'brushsize', NaN))) continue
    if (brushes.length === presetLimit) throw new Error('This Clip Studio Paint file contains too many brush presets.')
    const autoInterval = numeric(variant, 'brushautointervaltype', 0)
    const thickness = numeric(variant, 'brushthickness', 100)
    // CSP can store physical size units without a canvas resolution. Use its default 350 dpi.
    const unit = numeric(variant, 'brushsizeunit', 0)
    const sourceSize = Math.max(0.7, pixels(numeric(variant, 'brushsize', 6), unit))
    const size = clamp(sourceSize, 0.7, 2000)
    const notes = new Set<string>()
    if (unit) notes.add('Physical brush size was converted at 350 dpi.')
    if (autoInterval) notes.add('Automatic CSP brush spacing is approximated.')
    const { detail, pressureSensitive, stabilization } = readSutDetail(variant, sourceSize, notes)
    // Sketchlet scales tip height. CSP scales width for horizontal thickness.
    // Exchange axes only when the imported brush actually scales thickness.
    const horizontal = numeric(variant, 'brushverticalthicknes', 1) === 0 &&
      (thickness !== 100 || !!detail.thicknessPressure)
    const sprayAngle = detail.spray ? numeric(variant, 'brushrotationinspray', 0) : 0
    const rotation = signedAngle(numeric(variant, 'brushrotation', 0)) - (horizontal ? 90 : 0) + signedAngle(sprayAngle)
    // Dense automatic intervals must overlap along the narrow axis too.
    // A 10% gap on the long axis leaves visible teeth on an 18% nib.
    // Close, line-following tips need several impressions across each
    // short edge to keep random rotations from cutting into the stroke.
    const close = autoInterval === 3 && detail.angleMode === 'direction' && !detail.spray
    const spacing = close ? 2.5 : autoInterval ? automaticSpacing(autoInterval) : numeric(variant, 'brushinterval', 10)
    const narrow = (close || autoInterval === 1 || autoInterval === 2) && !detail.spray && thickness > 0 && thickness < 100
    const brush: BrushPreset = {
      name: (text(node, 'nodename').trim() || name.trim() || 'Clip Studio Paint brush').slice(0, 128),
      size,
      opacity: clamp(numeric(variant, 'opacity', 100), 1, 100),
      flow: clamp(numeric(variant, 'brushflow', 100), 1, 100),
      hardness: clamp(numeric(variant, 'brushhardness', 100), 0, 100),
      spacing: clamp(narrow ? spacing * thickness / 100 : spacing, 1, 500),
      roundness: clamp(thickness, 1, 100),
      angle: signedAngle(rotation),
      pressure: pressureSensitive,
    }
    if (stabilization !== undefined) brush.stabilization = stabilization

    if (numeric(variant, 'brushusepatternimage', 0)) {
      const { paths, count } = materialPaths(variant.get('brushpatternimagearray'))
      if (!paths.length) throw new Error('This Clip Studio Paint brush has an unsupported tip reference.')
      const { tips: [tip, ...extraTips], unavailable, limited, failure } = await readMaterials(paths, tipLimit)
      if (tip) {
        brush.tip = horizontal ? rotateTip(tip) : tip
        if (extraTips.length) brush.extraTips = horizontal ? extraTips.map(rotateTip) : extraTips
        detail.shape = 'material'
        notes.add(extraTips.length ? 'The brush tips use their embedded previews.' : 'The brush tip uses its embedded preview.')
      } else if (limited) {
        notes.add('A round tip replaces the CSP brush tips beyond Sketchlet’s file decoding limit.')
      } else if (paths.some((path) => /^\.:Paint\d+:/i.test(path))) {
        notes.add('A round tip replaces the CSP library tip missing from this file.')
      } else {
        throw failure ?? new Error('This Clip Studio Paint brush needs a tip material without an embedded PNG preview.')
      }
      if (tip && (unavailable || paths.length < Math.min(count, referenceLimit))) notes.add('Some CSP brush tips could not be loaded.')
      if (limited && tip) notes.add('Some CSP brush tips exceeded Sketchlet’s file decoding limit.')
      if (count > tipLimit) notes.add('Sketchlet imports up to 16 tips per brush.')
      const flipX = numeric(variant, 'brushpatternreversehorizontal', 0)
      const flipY = numeric(variant, 'brushpatternreversevertical', 0)
      if (flipX === 1) detail[horizontal ? 'flipY' : 'flipX'] = true
      if (flipY === 1) detail[horizontal ? 'flipX' : 'flipY'] = true
      if (flipX > 1 || flipY > 1) notes.add('Random or stroke-based tip flipping could not be reproduced.')
    }

    const texture = materialPaths(variant.get('textureimage'))
    if (texture.count) {
      const { tips: [textureTip], limited } = await readMaterials(texture.paths, 1, true)
      if (textureTip) {
        brush.textureTip = textureTip
        detail.texture = 'material'
        notes.add('The brush texture uses its embedded preview.')
      } else {
        notes.add(limited ? 'The CSP texture exceeded Sketchlet’s file decoding limit.' : 'The CSP texture could not be loaded.')
      }
    }
    if (detail.dual && numeric(variant, 'dualusepatternimage', 0)) {
      const { paths, count } = materialPaths(variant.get('dualpatternimagearray'))
      const flipX = numeric(variant, 'dualpatternreversehorizontal', 0)
      const flipY = numeric(variant, 'dualpatternreversevertical', 0)
      const { tips: [tip], limited } = await readMaterials(paths, 1, false, flipX === 1, flipY === 1)
      if (tip) {
        brush.dualTip = tip
        detail.dualShape = 'material'
        notes.add('The secondary brush tip uses its embedded preview.')
      } else {
        notes.add(limited ? 'The secondary brush tip exceeded Sketchlet’s file decoding limit.' :
          'A round tip replaces the unavailable secondary CSP brush tip.')
      }
      if (count > 1) notes.add('Only one of the CSP secondary brush tips is used.')
      if (flipX > 1 || flipY > 1) notes.add('Random or stroke-based tip flipping could not be reproduced.')
    }
    if (Object.keys(detail).length) brush.detail = detail
    if (notes.size) brush.importNotes = [...notes]
    brushes.push(brush)
  }
  if (!brushes.length) throw new Error('No supported Clip Studio Paint brush presets were found in this .sut file.')
  return brushes
}
