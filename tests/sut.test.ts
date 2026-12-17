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

type Point = [number, number]

function curveBlock(points: Point[]): Buffer {
  if (!points.length) return Buffer.alloc(0)
  const block = Buffer.alloc(12 + 16 * points.length)
  block.writeUInt32BE(12, 0)
  block.writeUInt32BE(points.length, 4)
  block.writeUInt32BE(16, 8)
  points.forEach(([x, y], index) => {
    block.writeDoubleBE(x, 12 + 16 * index)
    block.writeDoubleBE(y, 20 + 16 * index)
  })
  return block
}

function effector(
  flags: number, minimums: number[], pressure: Point[] = [], tilt: Point[] = [], tiltMax = 100, header = 44,
): Buffer {
  const pressureBlock = curveBlock(pressure)
  const tiltBlock = curveBlock(tilt)
  const blob = Buffer.alloc(header)
  blob.writeUInt32BE(header, 0)
  blob.writeUInt32BE(0xf0, 4)
  blob.writeUInt32BE(flags, 8)
  minimums.forEach((value, index) => blob.writeInt32BE(value, 12 + 4 * index))
  blob.writeUInt32BE(pressureBlock.length, 32)
  blob.writeUInt32BE(tiltBlock.length, 36)
  if (header >= 44) blob.writeUInt32BE(tiltMax, 40)
  return Buffer.concat([blob, pressureBlock, tiltBlock])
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
      roundness: 40, angle: -150, pressure: true, detail: { pressureCurve: [0, 0, 100, 100] },
    }])
  })

  it('keeps the long axis of a fixed horizontal-thickness calligraphy tip at minus 30 degrees', async () => {
    const data = databaseFile(db => {
      settingsDatabase(db)
      db.exec('UPDATE Variant SET BrushRotation = 60, BrushThickness = 18, BrushVerticalThicknes = 0, BrushAutoIntervalType = 2 WHERE VariantID = 2')
      addSettings(db, { BrushRotationEffector: 3 })
    })
    const [brush] = await readSut(data, 'Calligraphy')
    expect(brush).toMatchObject({ angle: -30, roundness: 18, spacing: 1.8 })
    expect(brush.detail?.angleMode).toBeUndefined()
  })

  it.each([
    { flags: 0x43, notes: undefined },
    { flags: 2, notes: undefined },
    { flags: 0x53, notes: ['Some CSP angle dynamics could not be reproduced.'] },
  ])('imports line direction without random rotation from flags $flags', async ({ flags, notes }) => {
    const data = databaseFile((db) => {
      settingsDatabase(db)
      addSettings(db, { BrushRotationEffector: flags })
    })
    const [brush] = await readSut(data, 'Directional tip')
    expect(brush.detail?.angleMode).toBe('direction')
    expect(brush.detail).not.toHaveProperty('angleRandom')
    expect(brush.importNotes).toEqual(notes)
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

  it('imports size pressure handles and sparse ink, tip, spray and correction settings', async () => {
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
    const [brush] = await readSut(data, 'Detailed brush')
    expect(brush).toMatchObject({
      name: '鉛筆', size: 40, angle: -135, stabilization: 72, pressure: true,
      detail: {
        pressureCurve: [0, 12.5, 50, 75, 100, 100], minSize: 15, minPixel: true, screenSize: true,
        sizeTilt: 20, sizeSpeed: 25, sizeRandom: 5, opacityPressure: 60, opacityRandom: 20,
        densityPressure: 50, gapRandom: 30, blend: 'multiply', aa: 'strong', densityGap: true,
        angleRandom: 45, ribbon: true, continuous: true,
        spray: true, particleSize: 25, particles: 32, deviation: 30, particleAngle: 90,
        postCorrection: 26, sharp: true, adjustSpeed: true,
        mixing: 'blend', paint: 46, paintDensity: 50, stretch: 70, edge: 6, edgeOpacity: 75,
      },
      importNotes: expect.arrayContaining(['CSP color mixing is approximated.']),
    })
    expect(brush.detail).not.toHaveProperty('angleMode')
  })

  it('imports independent pressure and tilt blocks, amplified size, density speed, and thickness pressure', async () => {
    const data = databaseFile((db) => {
      settingsDatabase(db)
      db.prepare('UPDATE Variant SET BrushSizeEffector = ? WHERE VariantID = 2').run(
        effector(0x30, [0, 100], [[0, 0], [0.5, 0.125], [1, 1]], [[0, 1], [0.5, 0.25], [1, 0]], 150),
      )
      addSettings(db, {
        BrushOpacityEffector: effector(0x30, [20, 25], [[0, 0.25], [0.5, 0.75], [1, 1]], [[0, 0], [1, 0.5]], 100, 48),
        BrushFlowEffector: effector(0x70, [15, 10, 40], [[0, 1], [1, 0]], [[0, 0.5], [1, 0]], 100, 40),
        BrushThicknessEffector: effector(0x10, [50], [[0, 0], [0.5, 0], [1, 1]]),
        BrushRotationEffector: 3,
      })
    })
    const [brush] = await readSut(data, 'Dynamics')
    expect(brush.detail).toEqual({
      pressureCurve: [0, 0, 50, 12.5, 100, 100],
      sizeTiltMax: 150, sizeTiltCurve: [0, 0, 50, 25, 100, 100],
      opacityPressure: 80, opacityPressureCurve: [0, 25, 50, 75, 100, 100],
      opacityTilt: 75, opacityTiltCurve: [0, 50, 100, 0],
      densityPressure: 85, densityPressureCurve: [0, 100, 100, 0],
      densityTilt: 90, densityTiltCurve: [0, 0, 100, 50], densitySpeed: 60,
      thicknessPressure: 50, thicknessPressureCurve: [0, 0, 50, 0, 100, 100],
    })
    expect(brush.importNotes).toBeUndefined()
  })

  it('extends missing endpoints, preserves collinear handles, and omits matching two-point defaults', async () => {
    const data = databaseFile((db) => {
      settingsDatabase(db)
      addSettings(db, {
        BrushOpacityEffector: effector(0x30, [20, 25], [[0, 0], [0.2, 0.2], [1, 1]], [[0.125, 1], [0.875, 0]]),
        BrushFlowEffector: effector(0x30, [15, 10], [[0, 0], [1, 1]], [[0, 0], [1, 1]]),
      })
    })
    const [brush] = await readSut(data, 'Extended response')
    expect(brush.detail).toMatchObject({
      opacityPressureCurve: [0, 0, 20, 20, 100, 100],
      opacityTiltCurve: [0, 0, 12.5, 0, 87.5, 100, 100, 100],
    })
    expect(brush.detail).not.toHaveProperty('densityPressureCurve')
    expect(brush.detail).not.toHaveProperty('densityTiltCurve')
    expect(brush.importNotes).toBeUndefined()
  })

  it('checks the 256-point limit after extending the endpoints', async () => {
    const points: Point[] = Array.from({ length: 256 }, (_, i) => [i / 255, i % 2])
    const missingStart: Point[] = [[0.001, 0], ...points.slice(1)]
    const data = databaseFile((db) => {
      settingsDatabase(db)
      addSettings(db, {
        BrushOpacityEffector: effector(0x10, [20], points),
        BrushFlowEffector: effector(0x10, [15], missingStart),
      })
    })
    const [brush] = await readSut(data, 'Large response')
    expect(brush.detail?.opacityPressureCurve).toEqual(points.flatMap(([x, y]) => [100 * x, 100 * y]))
    expect(brush.detail).not.toHaveProperty('densityPressureCurve')
    expect(brush.importNotes).toEqual(['The brush density pressure curve could not be read.'])
  })

  it('falls back if reversing tilt collapses distinct inputs at floating-point precision', async () => {
    const data = databaseFile((db) => {
      settingsDatabase(db)
      addSettings(db, {
        BrushOpacityEffector: effector(0x20, [0, 20], [], [[0, 0], [Number.EPSILON / 8, 1], [1, 0]]),
      })
    })
    const [brush] = await readSut(data, 'Nearly coincident response')
    expect(brush.detail?.opacityTilt).toBe(80)
    expect(brush.detail).not.toHaveProperty('opacityTiltCurve')
    expect(brush.importNotes).toEqual(['The brush opacity tilt curve could not be read.'])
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
    expect(brush.detail?.pressureCurve).toEqual([0, 0, 100, 100])
  })

  it.each([[175, 175, undefined], [250, 200, ['Some CSP tilt limits could not be reproduced.']]])(
    'imports an opacity tilt maximum of %i as %i with zero reduction strength', async (maximum, expected, notes) => {
      const data = databaseFile((db) => {
        settingsDatabase(db)
        addSettings(db, {
          BrushOpacityEffector: effector(0x20, [0, 100], [], [[0, 1], [1, 0]], maximum),
        })
      })
      const [brush] = await readSut(data, 'Opacity tilt')
      expect(brush.detail?.opacityTiltMax).toBe(expected)
      expect(brush.detail?.opacityTiltCurve).toEqual([0, 0, 100, 100])
      expect(brush.detail).not.toHaveProperty('opacityTilt')
      expect(brush.importNotes).toEqual(notes)
    },
  )

  it('preserves all off-grid tilt handles after a damaged pressure block', async () => {
    const data = databaseFile((db) => {
      settingsDatabase(db)
      const tilt: Point[] = [[0, 0], [0.125, 1], [0.25, 0], [0.375, 0.25], [0.9375, 0], [1, 0]]
      const flow = effector(0x30, [5, 30], [[0, 0], [1, 1]], tilt)
      flow.writeDoubleBE(NaN, 64)
      addSettings(db, { BrushFlowEffector: flow })
    })
    const [brush] = await readSut(data, 'Damaged response')
    expect(brush.detail).toMatchObject({
      densityPressure: 95, densityTilt: 70, densityTiltCurve: [0, 0, 6.25, 0, 62.5, 25, 75, 0, 87.5, 100, 100, 0],
    })
    expect(brush.detail).not.toHaveProperty('densityPressureCurve')
    expect(brush.importNotes).toEqual(['The brush density pressure curve could not be read.'])
  })

  it.each([
    { dynamic: false, angle: -150, width: 2, height: 1 },
    { dynamic: true, angle: 120, width: 1, height: 2 },
  ])('saves the material tip alpha with thickness dynamics $dynamic', async ({ dynamic, angle, width, height }) => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR4nGMQ0Qj4zwAEAAicAYyDuaz9AAAAAElFTkSuQmCC', 'base64')
    const data = databaseFile((db) => {
      settingsDatabase(db)
      useMaterial(db)
      db.exec('ALTER TABLE Variant ADD COLUMN BrushThicknessEffector BLOB')
      db.exec('UPDATE Variant SET BrushThickness = 100, BrushVerticalThicknes = 0 WHERE VariantID = 2')
      if (dynamic) {
        db.prepare('UPDATE Variant SET BrushThicknessEffector = ? WHERE VariantID = 2').run(effector(0x10, [50]))
      }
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

    await expect(readSut(data, 'Sampled brush')).resolves.toMatchObject([{ angle, tip: { width, height, alpha: '/wA=' } }])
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

  it('imports a directional horizontal tip with Compare density and per-dab pressure-sensitive texture subtraction', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR4nGMQ0Qj4zwAEAAicAYyDuaz9AAAAAElFTkSuQmCC', 'base64')
    const data = databaseFile((db) => {
      settingsDatabase(db)
      db.exec('UPDATE Variant SET BrushRotation = 0, BrushThickness = 60, BrushVerticalThicknes = 0, BrushAutoIntervalType = 3 WHERE VariantID = 2')
      addSettings(db, {
        BrushRotationEffector: 0xc3, BrushRotationRandomScale: 23, CompositeMode: 34,
        TextureImage: materialReference(materialPath), TextureCompositeMode: 2, TextureForPlot: 1, TextureDensity: 65,
        TextureDensityEffector: effector(0x10, [41], [[0, 1], [0.625, 0.25], [1, 0]]),
      })
      db.exec('CREATE TABLE MaterialFile (OriginalPath TEXT, FileData BLOB)')
      db.prepare('INSERT INTO MaterialFile VALUES (?, ?)').run(materialPath, thumbnailArchive(png))
    })
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ close: vi.fn() }))
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          translate: vi.fn(), scale: vi.fn(), drawImage: vi.fn(),
          getImageData: () => ({ data: new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 128]) }),
        }),
      }),
    })

    const [brush] = await readSut(data, 'Textured lines')
    expect(brush).toMatchObject({
      roundness: 60,
      angle: -90,
      spacing: 1.5,
      textureTip: { width: 2, height: 1, alpha: 'AIA=' },
      detail: {
        angleMode: 'direction',
        blend: 'compare-density',
        texture: 'material',
        textureDensity: 65,
        textureMode: 'subtract',
        textureEach: true,
        texturePressure: 59,
        texturePressureCurve: [0, 100, 62.5, 25, 100, 0],
      },
      importNotes: ['Automatic CSP brush spacing is approximated.', 'The brush texture uses its embedded preview.'],
    })
    expect(brush.detail?.angleRandom).toBeCloseTo(41.4)
  })

  it('retains texture pressure strength when the curve is damaged and reports unsupported inputs', async () => {
    const data = databaseFile((db) => {
      settingsDatabase(db)
      const textureEffect = effector(0x30, [41, 50], [[0, 1], [1, 0]])
      textureEffect.writeDoubleBE(NaN, 64)
      addSettings(db, { TextureImage: materialReference(materialPath), TextureDensityEffector: textureEffect })
    })
    const [brush] = await readSut(data, 'Damaged texture response')
    expect(brush.detail?.texturePressure).toBe(59)
    expect(brush.detail).not.toHaveProperty('texturePressureCurve')
    expect(brush.importNotes).toEqual([
      'The brush texture pressure curve could not be read.',
      'Some CSP texture density effects could not be reproduced.',
      'The CSP texture could not be loaded.',
    ])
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
