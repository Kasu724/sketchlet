import { expect, test } from 'vitest'
import { Drawing } from '../src/core/drawing.js'

const pad = () => new Drawing({ getContext: () => null } as unknown as HTMLCanvasElement)

test('area spans split at row boundaries, round-trip, clear and undo as one operation', () => {
  const drawing = pad()
  const mask = new Uint8Array(1200 * 900)
  expect(drawing.area(mask, '#aabbcc', 50)).toBe(false)
  mask.fill(255, 1198, 1203)
  mask[1203] = 48
  expect(drawing.area(mask, '#aabbcc', 50)).toBe(true)
  const doc = drawing.getDocument()
  expect(doc.version).toBe(4)
  expect(doc.operations).toEqual([{ type: 'fill', color: '#aabbcc', opacity: 50, runs: [1198, 2, 255, 1200, 3, 255, 1203, 1, 48] }])
  expect(drawing.clear()).toBe(true)
  const saved = drawing.getDocument()
  drawing.loadDocument(saved)
  expect(drawing.empty).toBe(true)
  drawing.undo()
  expect(drawing.empty).toBe(false)
  expect(drawing.getDocument()).toEqual(doc)
  drawing.undo()
  expect(drawing.empty).toBe(true)
  expect(drawing.version).toBe(1)
})

test('validate spans and reject invalid area documents atomically', () => {
  const drawing = pad()
  const fill = { type: 'fill', color: '#abcdef', opacity: 100, runs: [42, 1, 255] }
  const doc = { version: 4, width: 1200, height: 900, operations: [fill] }
  drawing.loadDocument(doc)
  for (const runs of [[], [0], [42, 1], [0, 0, 1], [1, 3, 2, 2, 4, 1], [-1, 1, 1],
    [1199, 2, 1], [0, 1, 0], [0, 1, 256], [0, .5, 1], [1080000, 1, 1]]) {
    expect(() => drawing.loadDocument({ ...doc, operations: [{ ...fill, runs }] })).toThrow()
  }
  for (const change of [{ opacity: NaN }, { opacity: 101 }, { color: 'red' }]) {
    expect(() => drawing.loadDocument({ ...doc, operations: [{ ...fill, ...change }] })).toThrow()
  }
  expect(() => drawing.loadDocument({ ...doc, version: 3 })).toThrow()
  expect(() => drawing.loadDocument({ ...doc, operations: [] })).toThrow()
  expect(drawing.getDocument()).toEqual(doc)
})
