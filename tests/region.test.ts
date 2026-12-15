import { expect, test } from 'vitest'
import { surface } from '../src/contract.js'
import { Drawing } from '../src/core/drawing.js'
import { corners, maskBounds, packMask, unpackMask } from '../src/core/region.js'

const create = () => new Drawing({ getContext: () => null } as unknown as HTMLCanvasElement)
const pen = { tool: 'pen', color: '#111111', size: 8 } as const
const mask = () => new Uint8Array(surface.width * surface.height).fill(255, 20, 40)
const destination = corners({ x: 200, y: 0, width: 20, height: 1 })

test('coverage runs are row-bounded and retain a soft edge', () => {
  const pixels = mask()
  pixels.fill(70, 1199, 1202)
  expect(maskBounds(pixels)).toEqual({ x: 0, y: 0, width: 1200, height: 2 })
  expect(packMask(pixels, 2)).toBeUndefined()
  const packed = packMask(pixels, 3)!
  expect([...packed]).toEqual([20,20,255,1199,1,70,1200,2,70])
  expect(unpackMask(packed).every((v,i) => v === pixels[i])).toBe(true)
})

test('transform undo follows its own selection and leaves a newer one alone', () => {
  const d = create()
  d.begin(pen, [.02,0,.5])
  d.finish()
  d.select(mask())
  d.beginTransform()
  expect(d.finishTransform(destination)).toBe(true)
  expect(d.selectionBounds?.x).toBe(200)
  const saved = d.getDocument()
  expect(saved.version).toBe(7)
  d.undo()
  expect(d.selectionBounds?.x).toBe(20)
  expect(d.version).toBe(1)
  d.redo()
  expect(d.selectionBounds?.x).toBe(200)
  d.select(new Uint8Array(mask().length).fill(255, 4, 7))
  d.undo()
  expect(d.selectionBounds?.x).toBe(4)
  d.loadDocument(saved)
  expect(d.selection).toBeUndefined()
  expect(d.getDocument()).toEqual(saved)
  const op = saved.operations[1]
  if (op.type !== 'region') throw new Error('Expected region edit')
  op.quad![0][0] = 12
  op.runs[0] = 0
  expect(d.getDocument().operations[1]).toMatchObject({ runs: [20,20,255], quad: destination })
})

test('clip and region validation is atomic and layer locks apply to selections', () => {
  const d = create()
  d.select(mask())
  d.begin(pen, [.02,0,.5])
  d.finish()
  const original = d.getDocument()
  const stroke = original.operations[0]
  const region = { type: 'region', action: 'transform', runs: [20,20,255], quad: destination }
  for (const invalid of [
    { ...original, version: 6 },
    { ...original, operations: [{ ...stroke, clip: [1199,2,255] }] },
    ...[{ quad: undefined }, { quad: [[NaN,1], ...destination.slice(1)] }, { runs: [] }, { layer: 8 }, { action: 'more' }]
      .map(fields => ({ ...original, operations: [stroke, { ...region, ...fields }] })),
  ]) {
    expect(() => d.loadDocument(invalid)).toThrow()
    expect(d.getDocument()).toEqual(original)
  }
  d.editLayer({ action: 'set', key: 'alphaLock', value: true, id: 1 })
  expect(d.editSelection('erase')).toBe(false)
  expect(d.editSelection('cut')).toBe(false)
  expect(d.beginTransform()).toBeUndefined()
  expect(d.editSelection('copy')).toBe(true)
  expect(d.stack.active).toBe(2)
  d.undo()
  expect(d.stack.active).toBe(1)
  d.editLayer({ action: 'set', key: 'locked', value: true, id: 1 })
  expect(d.editSelection('copy')).toBe(false)
  expect(d.area(mask(), pen.color, 100)).toBe(false)
})
