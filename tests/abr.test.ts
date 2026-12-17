import { describe, expect, it } from 'vitest'
import { readAbr } from '../src/brushes/abr.js'

const zeros = (length: number) => Array.from({ length }, () => 0)
const u16 = (value: number) => [(value >>> 8) & 255, value & 255]
const u32 = (value: number) => [...u16(value >>> 16), ...u16(value)]
const ascii = (value: string) => Array.from(value, (character) => character.charCodeAt(0))

function unicode(value: string): number[] {
  return [...u32(value.length + 1), ...value.split('').flatMap((character) => u16(character.charCodeAt(0))), 0, 0]
}

function block(payload: number[], alignment = 1): number[] {
  return [...u32(payload.length), ...payload, ...zeros((alignment - payload.length % alignment) % alignment)]
}

function bitmap(width: number, height: number, pixels: number[], depth = 8, compression = 0): number[] {
  return [...u32(-2), ...u32(-3), ...u32(height - 2), ...u32(width - 3), ...u16(depth), compression, ...pixels]
}

function legacyBrush(type: number, payload: number[], spacing = 25): number[] {
  return [...u16(type), ...block([...u32(0), ...u16(spacing), ...payload])]
}

function section(type: string, payload: number[]): number[] {
  return [...ascii('8BIM'), ...ascii(type), ...block(payload, 4)]
}

function sample(id: string, subversion: number, data: number[]): number[] {
  return block([id.length, ...ascii(id), ...zeros(subversion === 1 ? 10 : 264), ...data], 4)
}

function id(value: string): number[] {
  return [...u32(value.length === 4 ? 0 : value.length), ...ascii(value)]
}

type Field = [name: string, type: string, payload: number[]]

function descriptor(classId: string, fields: Field[]): number[] {
  return [
    ...u32(0), ...id(classId), ...u32(fields.length),
    ...fields.flatMap(([name, type, payload]) => [...id(name), ...ascii(type), ...payload]),
  ]
}

function unit(name: string, unitId: string, value: number): Field {
  const data = new DataView(new ArrayBuffer(8))
  data.setFloat64(0, value)
  return [name, 'UntF', [...ascii(unitId), ...new Uint8Array(data.buffer)]]
}

function descriptorSection(brushes: number[][]): number[] {
  return section('desc', [
    ...u32(16), ...descriptor('null', [
      ['Brsh', 'VlLs', [...u32(brushes.length), ...brushes.flatMap((brush) => [...ascii('Objc'), ...brush])]],
    ]),
  ])
}

describe('Photoshop ABR import', () => {
  it('reads legacy computed geometry and settings from a sliced buffer', async () => {
    const first = legacyBrush(1, [...u16(37), ...u16(65), ...u16(-22), ...u16(42)], 44)
    const data = Uint8Array.from([99, ...u16(1), ...u16(1), ...first, 99]).subarray(1, -1)
    await expect(readAbr(data, 'Legacy')).resolves.toEqual([{
      name: 'Legacy 1', size: 37, opacity: 100, flow: 100, hardness: 42, spacing: 44,
      roundness: 65, angle: -22, pressure: true,
    }])
  })

  it('preserves a legacy Unicode name and decodes signed PackBits commands', async () => {
    const packBits = [...u16(5), ...u16(2), 128, 2, 0, 128, 255, 254, 70]
    const brush = legacyBrush(2, [...unicode('Café 水'), ...zeros(9), ...bitmap(3, 2, packBits, 8, 1)], 38)
    const data = Uint8Array.from([...u16(2), ...u16(1), ...brush])
    await expect(readAbr(data, 'Legacy')).resolves.toEqual([{
      name: 'Café 水', size: 3, opacity: 100, flow: 100, hardness: 100, spacing: 38,
      roundness: 100, angle: 0, pressure: true, tip: { width: 3, height: 2, alpha: 'AID/RkZG' },
    }])
  })

  it.each([[6, 1], [7, 2], [9, 2], [10, 2]])('reads modern version %i.%i sample sections', async (version, subversion) => {
    const data = Uint8Array.from([
      ...u16(version), ...u16(subversion), ...section('patt', [10, 20, 30]),
      ...section('samp', sample('test-sample', subversion, bitmap(2, 1, [20, 255]))),
    ])
    await expect(readAbr(data, 'Texture')).resolves.toMatchObject([
      { name: 'Texture 1', size: 2, tip: { width: 2, height: 1, alpha: 'FP8=' } },
    ])
  })

  it('uses modern descriptors in file order and matches sampled brushes by ID', async () => {
    const linked = '2b2d179b-8145-469c-ba4a-05ca8ce5e7aa'
    const computed = descriptor('brushPreset', [
      ['Nm  ', 'TEXT', unicode('Soft round')],
      ['Brsh', 'Objc', descriptor('computedBrush', [
        unit('Dmtr', '#Pxl', 48.5), unit('Hrdn', '#Prc', 25), unit('Rndn', '#Prc', 50),
        unit('Angl', '#Ang', -38), unit('Spcn', '#Prc', 18),
      ])],
    ])
    const stamped = descriptor('brushPreset', [
      ['Nm  ', 'TEXT', unicode('Stipple')],
      ['Brsh', 'Objc', descriptor('sampledBrush', [
        ['sampledData', 'TEXT', unicode(linked.toUpperCase())], unit('Dmtr', '#Pxl', 82),
      ])],
      unit('Spcn', '#Prc', 45),
      ['useTipDynamics', 'bool', [1]],
      ['szVr', 'Objc', descriptor('null', [['bVTy', 'long', u32(2)]])],
      ['toolOptions', 'Objc', descriptor('null', [['Opct', 'long', u32(65)], ['flow', 'long', u32(75)]])],
    ])
    const data = Uint8Array.from([
      ...u16(10), ...u16(2), ...descriptorSection([computed, stamped]),
      ...section('samp', [
        ...sample('unused-tip', 2, bitmap(1, 1, [30])),
        ...sample(linked, 2, bitmap(2, 1, [...u16(16384), ...u16(32768)], 16)),
      ]),
    ])
    await expect(readAbr(data, 'Modern')).resolves.toEqual([
      {
        name: 'Soft round', size: 48.5, opacity: 100, flow: 100, hardness: 25, spacing: 18,
        roundness: 50, angle: -38, pressure: false,
      },
      {
        name: 'Stipple', size: 82, opacity: 65, flow: 75, hardness: 100, spacing: 45,
        roundness: 100, angle: 0, pressure: true, tip: { width: 2, height: 1, alpha: 'gP8=' },
      },
    ])
  })

  it('reduces large tips to the portable pixel limit with area averaging', async () => {
    const alpha = Array.from({ length: 512 }, (_, index) => (index % 2 === 0 ? 0 : 255))
    const brush = legacyBrush(2, [...zeros(9), ...bitmap(512, 1, alpha)])
    const [preset] = await readAbr(Uint8Array.from([...u16(1), ...u16(1), ...brush]), 'Large')
    expect(preset.size).toBe(512)
    expect(preset.tip).toEqual({ width: 256, height: 1, alpha: btoa(String.fromCharCode(...new Uint8Array(256).fill(128))) })
  })

  it('imports size, opacity and flow pressure independently', async () => {
    const controlled = descriptor('brVr', [['bVTy', 'long', u32(2)]])
    const shape: Field = ['Brsh', 'Objc', descriptor('computedBrush', [])]
    const data = Uint8Array.from([
      ...u16(6), ...u16(1), ...descriptorSection([
        descriptor('brushPreset', [shape, ['useTipDynamics', 'bool', [1]], ['szVr', 'Objc', controlled]]),
        descriptor('brushPreset', [shape, ['usePaintDynamics', 'bool', [1]], ['opVr', 'Objc', controlled]]),
        descriptor('brushPreset', [shape, ['usePaintDynamics', 'bool', [1]], ['prVr', 'Objc', controlled]]),
        descriptor('brushPreset', [shape, ['toolOptions', 'Objc', descriptor('null', [
          ['usePressureOverridesOpacity', 'bool', [1]],
          ['prVr', 'Objc', controlled],
        ])]]),
        descriptor('brushPreset', [shape, ['usePaintDynamics', 'bool', [0]], ['opVr', 'Objc', controlled]]),
      ]),
    ])
    expect((await readAbr(data, 'Dynamics')).map(({ pressure, detail }) => [pressure, detail])).toEqual([
      [true, undefined],
      [false, { opacityPressure: 100 }],
      [false, { densityPressure: 100 }],
      [false, { opacityPressure: 100, densityPressure: 100 }],
      [false, undefined],
    ])
  })

  it('falls back to available tips when a metadata value uses an unsupported encoding', async () => {
    const data = Uint8Array.from([
      ...u16(6), ...u16(1),
      ...section('desc', [...u32(16), ...descriptor('null', [['Brsh', 'Xxxx', []]])]),
      ...section('samp', sample('sample', 1, bitmap(1, 1, [255]))),
    ])
    await expect(readAbr(data, 'Fallback')).resolves.toMatchObject([{ name: 'Fallback 1', tip: { alpha: '/w==' } }])
  })

  it('rejects a PackBits row that overflows the expected decoded row length', async () => {
    const data = Uint8Array.from([
      ...u16(6), ...u16(1), ...section('samp', sample('bad', 1, bitmap(2, 1, [...u16(2), 254, 99], 8, 1))),
    ])
    await expect(readAbr(data, 'Bad')).rejects.toThrow('invalid PackBits row')
  })

  it('rejects a truncated record without consuming the following record', async () => {
    const bad = legacyBrush(2, [...zeros(9), ...bitmap(2, 2, [255])])
    const good = legacyBrush(1, [...u16(5), ...u16(100), ...u16(0), ...u16(100)])
    const data = Uint8Array.from([...u16(1), ...u16(2), ...bad, ...good])
    await expect(readAbr(data, 'Bad')).rejects.toThrow('truncated')
  })

  it('reports unsupported versions, subversions and tip encodings', async () => {
    await expect(readAbr(Uint8Array.of(0, 4, 0, 0), 'Unknown')).rejects.toThrow('Unsupported Photoshop brush version (4)')
    await expect(readAbr(Uint8Array.of(0, 10, 0, 3), 'Unknown')).rejects.toThrow('Unsupported Photoshop brush subversion (3)')
    const data = Uint8Array.from([
      ...u16(10), ...u16(2), ...section('samp', sample('sample', 2, bitmap(2, 1, [], 32))),
    ])
    await expect(readAbr(data, 'Unknown')).rejects.toThrow('Unsupported Photoshop brush bit depth (32)')
  })

  it('bounds input bytes, preset count and source tip dimensions', async () => {
    await expect(readAbr(new Uint8Array(32 * 1024 * 1024 + 1), 'Large')).rejects.toThrow('32 MiB')
    await expect(readAbr(Uint8Array.of(0, 1, 0, 65), 'Large')).rejects.toThrow('64 presets')
    const data = Uint8Array.from([
      ...u16(10), ...u16(2), ...section('samp', sample('large', 2, bitmap(10001, 1, []))),
    ])
    await expect(readAbr(data, 'Large')).rejects.toThrow('oversized tip dimensions')
  })
})
