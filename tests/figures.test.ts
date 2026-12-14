import { expect, test } from 'vitest'
import type { Sample } from '../src/contract.js'
import { Drawing } from '../src/core/drawing.js'

const triangle: Sample[] = [[.25, .25, .5], [.75, .25, .5], [.5, .75, .5]]

test('outlines and filled paths round-trip and undo as individual operations', () => {
  const pad = new Drawing({ getContext: () => null } as unknown as HTMLCanvasElement)
  expect(pad.figure([...triangle, triangle[0]], '#344556', 5, 100, false)).toBe(true)
  const outline = pad.getDocument()
  expect(outline.version).toBe(2)
  expect(pad.figure(triangle, '#bb0033', 12, 50, true)).toBe(true)
  const filled = pad.getDocument()
  expect(filled.version).toBe(3)
  expect(filled.operations[1]).toMatchObject({ fill: true, samples: triangle, brush: { opacity: 50 } })
  pad.loadDocument(JSON.parse(JSON.stringify(filled)))
  expect(pad.getDocument()).toEqual(filled)
  for (const invalid of [
    { ...filled, version: 2 },
    { ...outline, version: 3 },
    ...[{ fill: false }, { tool: 'eraser' }, { samples: triangle.slice(0, 2) }, { brush: undefined }]
      .map(change => ({ ...filled, operations: [{ ...filled.operations[1], ...change }] })),
  ]) {
    expect(() => pad.loadDocument(invalid)).toThrow(TypeError)
    expect(pad.getDocument()).toEqual(filled)
  }
  expect(pad.undo()).toBe(true)
  expect(pad.getDocument()).toEqual(outline)
  expect(pad.undo()).toBe(true)
  expect(pad.version).toBe(1)
})
