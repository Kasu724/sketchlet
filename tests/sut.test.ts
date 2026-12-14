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

function materialReference(...paths: string[]): Buffer {
  const reference = Buffer.alloc(8)
  reference.writeUInt32BE(8, 0)
  reference.writeUInt32BE(paths.length, 4)
  return Buffer.concat([reference, ...paths.map((name) => {
    const path = Buffer.from(name, 'utf16le')
    const item = Buffer.alloc(28 + path.length)
    item.writeUInt32BE(item.length, 0)
    item.writeUInt32BE(path.length, 4)
    path.copy(item, 8)
    item.writeUInt32BE(2, 8 + path.length)
    item.writeUInt32BE(1, 16 + path.length)
    return item
  })])
}

function useMaterial(db: DatabaseSync, ...paths: string[]) {
  db.prepare('UPDATE Variant SET BrushUsePatternImage = 1, BrushPatternImageArray = ? WHERE VariantID = 2')
    .run(materialReference(...(paths.length ? paths : [materialPath])))
}

function addSettings(db: DatabaseSync, settings: Record<string, number | Buffer>): void {
  for (const [column, value] of Object.entries(settings)) {
    db.exec(`ALTER TABLE Variant ADD COLUMN ${column} ${typeof value === 'number' ? 'REAL' : 'BLOB'}`)
    db.prepare(`UPDATE Variant SET ${column} = ? WHERE VariantID = 2`).run(value)
  }
}

function effector(flags: number, minimums: number[], points: [number, number][] = []): Buffer {
  const curveLength = points.length ? 12 + 16 * points.length : 0
  const blob = Buffer.alloc(44 + curveLength)
  blob.writeUInt32BE(44, 0)
  blob.writeUInt32BE(0xf0, 4)
  blob.writeUInt32BE(flags, 8)
  minimums.forEach((value, index) => blob.writeInt32BE(value, 12 + 4 * index))
  blob.writeUInt32BE(curveLength, 32)
  if (curveLength) {
    blob.writeUInt32BE(12, 44)
    blob.writeUInt32BE(points.length, 48)
    blob.writeUInt32BE(16, 52)
    points.forEach(([x, y], index) => {
      blob.writeDoubleBE(x, 56 + 16 * index)
      blob.writeDoubleBE(y, 64 + 16 * index)
    })
  }
  return blob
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

  it('resamples size pressure and imports sparse ink, tip, spray and correction settings', async () => {
    const data = databaseFile((db) => {
      settingsDatabase(db)
      db.prepare('UPDATE Variant SET BrushSize = 40, BrushSizeEffector = ? WHERE VariantID = 2')
        .run(effector(0xf0, [15, 80, 75, 95], [[0, 0.125], [0.5, 0.75], [1, 1]]))
      addSettings(db, {
        BrushAtLeast1Pixel: 1, BrushSizeSyncViewScale: 1, BrushOpacityEffector: effector(0x90, [40, 0, 0, 80]),
        BrushFlowEffector: effector(0x10, [50]), BrushIntervalEffector: effector(0x80, [0, 0, 0, 70]),
        CompositeMode: 2, AntiAlias: 3, BrushAdjustFlowByInterval: 1,
        BrushRotationEffector: 0x83, BrushRotationRandomScale: 25, BrushRibbon: 1, BrushContinuousPlot: 1,
        BrushUseSpray: 1, BrushSpraySize: 10, BrushSprayDensity: 99.2, BrushSprayBias: 40,
        BrushRotationInSpray: 15, BrushRotationEffectorInSpray: 0x81, BrushRotationRandomInSpray: 50,
        Stickness: 72, BrushUseRevision: 1, BrushRevision: 26, BrushSharpenCorner: 1, FlickerReductionBySpeed: 1,
        BrushUseWaterColor: 1, BrushMixColor: 46, BrushMixAlpha: 50, BrushMixColorExtension: 70,
        BrushUseWaterEdge: 1, BrushWaterEdgeRadius: 6, BrushWaterEdgeAlphaPower: 75,
      })
    })
    await expect(readSut(data, 'Detailed brush')).resolves.toMatchObject([{
      name: '鉛筆', size: 40, angle: -45, stabilization: 72, pressure: true,
      detail: {
        pressureCurve: [12.5, 43.75, 75, 87.5, 100], minSize: 15, minPixel: true, screenSize: true,
        sizeTilt: 20, sizeSpeed: 25, sizeRandom: 5, opacityPressure: 60, opacityRandom: 20,
        densityPressure: 50, gapRandom: 30, blend: 'multiply', aa: 'strong', densityGap: true,
        angleMode: 'direction', angleRandom: 45, ribbon: true, continuous: true,
        spray: true, particleSize: 25, particles: 32, deviation: 30, particleAngle: 90,
        postCorrection: 26, sharp: true, adjustSpeed: true,
        mixing: 'blend', paint: 46, paintDensity: 50, stretch: 70, edge: 6, edgeOpacity: 75,
      },
      importNotes: expect.arrayContaining(['CSP color mixing is approximated.']),
    }])
  })

  it('keeps a malformed curve from corrupting the remaining brush settings', async () => {
    const data = databaseFile((db) => {
      settingsDatabase(db)
      const malformed = effector(0x10, [35], [[0, 0], [1, 1]])
      malformed.writeUInt32BE(10_000, 48)
      db.prepare('UPDATE Variant SET BrushSizeEffector = ? WHERE VariantID = 2').run(malformed)
    })
    const [brush] = await readSut(data, 'Damaged curve')
    expect(brush).toMatchObject({ size: 24.5, pressure: true, detail: { minSize: 35 },
      importNotes: ['The brush size pressure curve could not be read.'] })
    expect(brush.detail).not.toHaveProperty('pressureCurve')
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

  it('imports the available primary, secondary and texture previews from their own references', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR4nGMQ0Qj4zwAEAAicAYyDuaz9AAAAAElFTkSuQmCC', 'base64')
    const extraPng = Buffer.from(png)
    extraPng.writeUInt32BE(1, 16)
    extraPng.writeUInt32BE(2, 20)
    const extraPath = '.:12:69:extra:data:material_0.layer'
    const texturePath = '.:12:69:paper:data:material_0.layer'
    const dualPath = '.:12:69:dual:data:material_0.layer'
    const data = databaseFile((db) => {
      settingsDatabase(db)
      useMaterial(db, 'missing first tip', materialPath, extraPath)
      addSettings(db, {
        BrushPatternReverseHorizontal: 1, BrushPatternOrderType: 3, TextureImage: materialReference(texturePath), TextureForPlot: 1,
        TextureDensity: 70, TextureScale2: 55, TextureRotate: 350, TextureReverseDensity: 1, TextureCompositeMode: 1,
        TextureBrightness: -22, TextureContrast: 12, UseDualBrush: 1, DualBrushCompositeMode: 2,
        DualSize: 60, SyncDualBrushSize: 1, DualRotation: 310, DualVerticalThicknes: 1, DualHardness: 45,
        DualInterval: 33, DualThickness: 70, DualFlow: 55, DualUsePatternImage: 1, DualPatternImageArray: materialReference(dualPath),
        DualPatternReverseVertical: 1,
      })
      db.exec('CREATE TABLE MaterialFile (OriginalPath TEXT, FileData BLOB)')
      for (const path of [texturePath, dualPath, materialPath]) {
        db.prepare('INSERT INTO MaterialFile VALUES (?, ?)').run(path, thumbnailArchive(png))
      }
      db.prepare('INSERT INTO MaterialFile VALUES (?, ?)').run(extraPath, thumbnailArchive(extraPng))
    })
    const decode = vi.fn().mockResolvedValue({ close: vi.fn() })
    const scale = vi.fn()
    vi.stubGlobal('createImageBitmap', decode)
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          translate: vi.fn(), scale, drawImage: vi.fn(),
          getImageData: () => ({ data: new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 128]) }),
        }),
      }),
    })

    const [brush] = await readSut(data, 'Material brush')
    expect(brush).toMatchObject({
      tip: { width: 2, height: 1, alpha: '/4A=' },
      extraTips: [{ width: 1, height: 2, alpha: '/4A=' }],
      textureTip: { width: 2, height: 1, alpha: 'AIA=' },
      dualTip: { width: 2, height: 1, alpha: '/4A=' },
      detail: {
        shape: 'material', flipX: true, repeat: 'random', texture: 'material', textureDensity: 70, textureScale: 55,
        textureAngle: -10, textureMode: 'subtract', textureEach: true, textureInvert: true,
        textureBrightness: -22, textureContrast: 12, dual: true, dualShape: 'material', dualMode: 'multiply',
        dualSize: 60, dualHardness: 45, dualSpacing: 33, dualAngle: 40, dualRoundness: 70, dualFlow: 55,
      },
    })
    expect(brush.importNotes).toEqual(expect.arrayContaining([
      'The brush tips use their embedded previews.', 'Some CSP brush tips could not be loaded.',
      'The brush texture uses its embedded preview.', 'The secondary brush tip uses its embedded preview.',
    ]))
    expect(decode).toHaveBeenCalledTimes(4)
    expect(scale.mock.calls).toEqual([[1, 1], [1, 1], [1, 1], [1, -1]])
  })

  it('bounds the number of tips per brush and total source pixels across presets', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR4nGMQ0Qj4zwAEAAicAYyDuaz9AAAAAElFTkSuQmCC', 'base64')
    png.writeUInt32BE(1000, 16)
    png.writeUInt32BE(1000, 20)
    const paths = Array.from({ length: 33 }, (_, index) => `material-${index}`)
    const data = databaseFile((db) => {
      settingsDatabase(db)
      useMaterial(db, ...paths.slice(0, 17))
      db.exec("INSERT INTO Node VALUES ('Second', 3, 0)")
      db.prepare('INSERT INTO Variant (VariantID, BrushSize, BrushUsePatternImage, BrushPatternImageArray) VALUES (3, 25, 1, ?)')
        .run(materialReference(...paths.slice(17)))
      db.exec('CREATE TABLE MaterialFile (OriginalPath TEXT, FileData BLOB)')
      const archive = thumbnailArchive(png)
      for (const path of paths) db.prepare('INSERT INTO MaterialFile VALUES (?, ?)').run(path, archive)
    })
    const decode = vi.fn().mockResolvedValue({ close: vi.fn() })
    vi.stubGlobal('createImageBitmap', decode)
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          translate: vi.fn(), scale: vi.fn(), drawImage: vi.fn(),
          getImageData: () => ({ data: new Uint8ClampedArray(4 * 256 * 256).fill(128) }),
        }),
      }),
    })

    const [first, second] = await readSut(data, 'Multiple assets')
    expect(first.extraTips).toHaveLength(15)
    expect(first.importNotes).toContain('Sketchlet imports up to 16 tips per brush.')
    expect(second.extraTips).toHaveLength(7)
    expect(second.importNotes).toContain('Some CSP brush tips exceeded Sketchlet’s file decoding limit.')
    expect(decode).toHaveBeenCalledTimes(24)
  })

  it('retains a preset that references an unbundled CSP library tip', async () => {
    const data = databaseFile((db) => {
      settingsDatabase(db)
      useMaterial(db, '.:Paint019:library:data:material_0.layer')
    })
    await expect(readSut(data, 'Library tip')).resolves.toMatchObject([{
      importNotes: ['A round tip replaces the CSP library tip missing from this file.'],
    }])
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
