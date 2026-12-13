import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readSut } from '../src/brushes/sut.js'

function databaseFile(populate: (db: DatabaseSync) => void): Uint8Array {
  const directory = mkdtempSync(join(tmpdir(), 'sketchlet-sut-'))
  const path = join(directory, 'brush.sut')
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA page_size = 512; PRAGMA encoding = "UTF-16le";')
    populate(db)
    db.close()
    return readFileSync(path)
  } finally {
    if (db.isOpen) db.close()
    unlinkSync(path)
    rmdirSync(directory)
  }
}

function settingsDatabase(db: DatabaseSync) {
  const extra = Array.from({ length: 150 }, (_, i) => 'unused' + i + ' BLOB').join(', ')
  db.exec('CREATE TABLE "Node" (NodeName TEXT, NodeVariantID INTEGER, NodeInitVariantID INTEGER)')
  db.exec('CREATE TABLE "Variant" (VariantID INTEGER PRIMARY KEY, "BrushSize" REAL, ' +
    'UnusedWithDefault TEXT DEFAULT (\'a,b\'), ' + extra + ', Opacity INTEGER, BrushFlow INTEGER, BrushHardness INTEGER, ' +
    'BrushInterval REAL, BrushAutoIntervalType INTEGER, BrushThickness INTEGER, BrushRotation REAL, ' +
    'BrushVerticalThicknes INTEGER, BrushSizeEffector BLOB, BrushUsePatternImage INTEGER, BrushPatternImageArray BLOB)')
  const addNode = db.prepare('INSERT INTO Node VALUES (?, ?, ?)')
  // Force interior table pages while leaving a single paint node.
  for (let n = 0; n < 80; n++) addNode.run('Folder ' + n, 0, 0)
  addNode.run('鉛筆', 2, 1)
  db.exec('INSERT INTO Variant (VariantID, BrushSize) VALUES (1, 99)')
  const pressure = Buffer.alloc(88)
  pressure.writeUInt32BE(44, 0)
  pressure.writeUInt32BE(0xf0, 4)
  pressure.writeUInt32BE(0x10, 8)
  pressure.writeUInt32BE(44, 32)
  pressure.writeUInt32BE(12, 44)
  pressure.writeUInt32BE(2, 48)
  pressure.writeUInt32BE(16, 52)
  pressure.writeDoubleBE(1, 72)
  pressure.writeDoubleBE(1, 80)
  db.prepare('INSERT INTO Variant (VariantID, BrushSize, Opacity, BrushFlow, BrushHardness, BrushInterval, ' +
    'BrushThickness, BrushRotation, BrushVerticalThicknes, BrushSizeEffector) VALUES (2, 24.5, 95, 63, 35, 22.5, 40, 210, 1, ?)')
    .run(pressure)
}

const materialPath = '.:12:69:sample:data:material_0.layer'

function useMaterial(db: DatabaseSync) {
  const path = Buffer.from(materialPath, 'utf16le')
  const reference = Buffer.alloc(36 + path.length)
  reference.writeUInt32BE(8, 0)
  reference.writeUInt32BE(1, 4)
  reference.writeUInt32BE(28 + path.length, 8)
  reference.writeUInt32BE(path.length, 12)
  path.copy(reference, 16)
  reference.writeUInt32BE(2, 16 + path.length)
  reference.writeUInt32BE(1, 24 + path.length)
  db.prepare('UPDATE Variant SET BrushUsePatternImage = 1, BrushPatternImageArray = ? WHERE VariantID = 2').run(reference)
}

function tarHeader(name: string, size: number): Buffer {
  const header = Buffer.alloc(512)
  header.write(name)
  header.write('0000644\0', 100)
  header.write(size.toString(8).padStart(11, '0') + '\0', 124)
  header.write('        ', 148)
  header.write('0', 156)
  header.write('ustar\0' + '00', 257)
  const sum = header.reduce((total, byte) => total + byte, 0)
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148)
  return header
}

function thumbnailArchive(png: Buffer): Buffer {
  // Precede the preview with a layer so reading the material spans several overflow pages.
  return Buffer.concat([
    tarHeader('data/material_0.layer', 4096), Buffer.alloc(4096),
    tarHeader('thumbnail/thumbnail.png', png.length), png,
    Buffer.alloc(512 - png.length), Buffer.alloc(1024),
  ])
}

describe('Clip Studio Paint brush import', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('joins the current node variant and reads settings across SQLite pages', async () => {
    await expect(readSut(databaseFile(settingsDatabase), 'from filename')).resolves.toEqual([{
      name: '鉛筆', size: 24.5, opacity: 95, flow: 63, hardness: 35, spacing: 22.5,
      roundness: 40, angle: -60, pressure: true,
    }])
  })

  it('applies the automatic spacing estimate and clamps unsupported ranges', async () => {
    const data = databaseFile((db) => {
      settingsDatabase(db)
      db.exec("UPDATE Node SET NodeName = '' WHERE NodeVariantID = 2")
      db.exec('UPDATE Variant SET BrushSize = 4000, Opacity = 0, BrushAutoIntervalType = 3, ' +
        'BrushThickness = -40, BrushSizeEffector = NULL WHERE VariantID = 2')
    })
    await expect(readSut(data, 'Fallback')).resolves.toMatchObject([{
      name: 'Fallback', size: 2000, opacity: 1, spacing: 25, roundness: 1, pressure: false,
    }])
  })

  it('passes the referenced material preview to the browser and saves its alpha', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR4nGMQ0Qj4zwAEAAicAYyDuaz9AAAAAElFTkSuQmCC', 'base64')
    const data = databaseFile((db) => {
      settingsDatabase(db)
      useMaterial(db)
      db.exec('CREATE TABLE MaterialFile (OriginalPath TEXT, FileData BLOB)')
      db.prepare('INSERT INTO MaterialFile VALUES (?, ?)').run('unrelated texture', new Uint8Array([1, 2, 3]))
      db.prepare('INSERT INTO MaterialFile VALUES (?, ?)').run(materialPath, thumbnailArchive(png))
    })

    const image = { close: vi.fn() }
    const decode = vi.fn<typeof createImageBitmap>().mockResolvedValue(image as unknown as ImageBitmap)
    const drawImage = vi.fn()
    vi.stubGlobal('createImageBitmap', decode)
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          translate: vi.fn(), scale: vi.fn(), drawImage,
          getImageData: () => ({ data: new Uint8ClampedArray([20, 40, 80, 255, 0, 0, 0, 0]) }),
        }),
      }),
    })

    await expect(readSut(data, 'Sampled brush')).resolves.toMatchObject([{ tip: { width: 2, height: 1, alpha: '/wA=' } }])
    expect(decode).toHaveBeenCalledOnce()
    const [imageFile, options] = decode.mock.calls[0]
    expect(imageFile).toBeInstanceOf(Blob)
    expect(new Uint8Array(await (imageFile as Blob).arrayBuffer())).toEqual(new Uint8Array(png))
    expect(options).toMatchObject({ resizeWidth: 2, resizeHeight: 1 })
    expect(drawImage).toHaveBeenCalledWith(image, 0, 0, 2, 1)
    expect(image.close).toHaveBeenCalledOnce()
  })

  it('reports a referenced material without an embedded preview', async () => {
    const data = databaseFile((db) => {
      settingsDatabase(db)
      useMaterial(db)
    })
    await expect(readSut(data, 'Missing tip')).rejects.toThrow('without an embedded PNG preview')
  })

  it('rejects a cycle in a table page tree', async () => {
    let rootPage = 0
    const data = databaseFile((db) => {
      settingsDatabase(db)
      const found = db.prepare("SELECT rootpage FROM sqlite_schema WHERE name = 'Node'").get()
      rootPage = Number(found?.rootpage)
    })
    const offset = (rootPage - 1) * 512
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
    expect(view.getUint8(offset)).toBe(0x05)
    view.setUint32(offset + 8, rootPage)
    await expect(readSut(data, 'Cyclic')).rejects.toThrow('damaged')
  })

  it('rejects an unrelated SQLite database, truncated pages, and oversized input', async () => {
    const other = databaseFile((db) => db.exec('CREATE TABLE Other (value text)'))
    await expect(readSut(other, 'Wrong format')).rejects.toThrow('No supported')
    await expect(readSut(databaseFile(settingsDatabase).subarray(0, 613), 'Truncated')).rejects.toThrow('damaged')
    await expect(readSut(new Uint8Array(32 * 1024 * 1024 + 1), 'Oversized')).rejects.toThrow('32 MiB')
  })
})
