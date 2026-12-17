import { expect, test } from 'vitest'
import { surface, type SketchDocument } from '../src/contract.js'
import { Drawing } from '../src/core/drawing.js'
import { maxLayers } from '../src/core/layers.js'

const create = () => new Drawing({ getContext: () => null } as unknown as HTMLCanvasElement)
const pen = { tool: 'pen', color: '#111111', size: 8 } as const

test('Paper is part of the blank sheet without adding ink or undo history', () => {
  const d = create()
  expect(d.stack.layers.map(layer => layer.name)).toEqual(['Paper', 'Layer 1'])
  expect(d.stack.active).toBe(1)
  expect(d.stack.paperOpacity).toBe(100)
  expect(d.empty).toBe(true)
  expect(d.undo()).toBe(false)
  expect(d.editLayer({ id: 1, action: 'down' })).toBe(false)
  expect(d.editLayer({ id: 0, action: 'up' })).toBe(false)
  expect(d.editLayer({ id: 0, action: 'set', key: 'alphaLock', value: true })).toBe(false)
  d.editLayer({ id: 0, action: 'select' })
  d.loadDocument(d.getDocument())
  expect(d.stack.active).toBe(0)
  expect(d.begin(pen, [.5, .5, .5])).toBe(false)
  expect(d.undo()).toBe(false)
  expect(d.editLayer({ id: 0, action: 'remove' })).toBe(true)
  d.loadDocument(d.getDocument())
  expect(d.stack.paperOpacity).toBe(0)
  expect(d.stack.active).toBe(1)
  d.undo()
  expect(d.stack.paperOpacity).toBe(100)
  d.redo()
  expect(d.stack.layers).toHaveLength(1)
})

test('unmarked histories preserve their original layer indices through undo and reload', () => {
  const d = create()
  const legacy = { version: 6, ...surface, activeLayer: 2, operations: [
    { type: 'layer', id: 1, action: 'add' }, { type: 'layer', id: 2, action: 'move', to: 0 },
  ] }
  d.loadDocument(legacy)
  expect(d.stack.layers.map(layer => layer.id)).toEqual([2, 1])
  expect(d.getDocument()).toEqual(legacy)
  d.undo()
  d.undo()
  d.loadDocument(d.getDocument())
  expect(d.stack.layers).toHaveLength(1)
  expect(() => d.loadDocument({ ...legacy, paper: true })).toThrow()
  expect(() => d.loadDocument({ ...legacy, paper: 'true' })).toThrow()
  d.loadDocument({ version: 1, ...surface, operations: [] })
  expect(d.stack.paperOpacity).toBe(100)
})

test('layer history round-trips marks, deletion, visibility and the selected layer', () => {
  const d = create()
  const paint = () => d.begin(pen, [.5, .5, .5]) && d.finish()
  expect(paint()).toBe(true)
  const initial = d.getDocument()
  expect(d.editLayer({ id: 1, action: 'add' })).toBe(true)
  expect(paint()).toBe(true)
  d.editLayer({ id: 2, action: 'set', key: 'opacity', value: 45 })
  d.editLayer({ id: 2, action: 'down' })
  d.editLayer({ id: 2, action: 'set', key: 'visible', value: false })
  expect(paint()).toBe(false)
  expect(d.editLayer({ id: 1, action: 'select' })).toBe(true)
  const doc = d.getDocument()
  expect(doc).toMatchObject({ version: 6, activeLayer: 1 })
  expect(doc.operations[2]).toMatchObject({ layer: 2 })
  d.loadDocument(JSON.parse(JSON.stringify(doc)))
  expect(d.getDocument()).toEqual(doc)
  expect(d.stack.layers.map(l => l.id)).toEqual([0, 2, 1])
  expect(d.clear()).toBe(true)
  expect(d.empty).toBe(true)
  expect(d.stack.marks.get(2)).toHaveLength(1)
  expect(d.editLayer({ id: 2, action: 'remove' })).toBe(true)
  expect(d.stack.marks.has(2)).toBe(false)
  d.undo()
  expect(d.stack.marks.get(2)).toHaveLength(1)
  d.redo()
  expect(d.stack.marks.has(2)).toBe(false)
  while (d.getDocument().operations.length > 1) d.undo()
  expect(d.getDocument()).toEqual(initial)
  expect(d.editLayer({ id: 1, action: 'remove' })).toBe(false)
})

test('alpha lock protects transparency across edits and full lock prevents painting', () => {
  const d = create()
  const draw = () => d.begin(pen, [.5, .5, .5]) && d.finish()
  draw()
  d.editLayer({ id: 1, action: 'set', key: 'alphaLock', value: true })
  expect(d.begin({ ...pen, tool: 'eraser' }, [0, 0, 0])).toBe(false)
  expect(d.clear()).toBe(false)
  expect(draw()).toBe(true)
  d.editLayer({ id: 1, action: 'set', key: 'alphaLock', value: false })
  d.editLayer({ id: 1, action: 'set', key: 'locked', value: true })
  d.loadDocument(d.getDocument())
  expect(d.stack.marks.get(1)?.map(m => !!m.alphaLock)).toEqual([false, true])
  expect(draw()).toBe(false)
  expect(d.figure([[0, 0, 0], [1, 1, 0]], pen.color, 4, 100, false)).toBe(false)
  expect(d.clear()).toBe(false)
  expect(d.editLayer({ id: 1, action: 'remove' })).toBe(false)
})

test('a multi-row move is atomic, ignores unchanged positions and preserves paint', () => {
  const d = create()
  d.begin(pen, [.25, .25, .5])
  d.finish()
  for (let id = 1; id < 5; id++) d.editLayer({ id, action: 'add' })
  const order = () => d.stack.layers.map(layer => layer.id)
  expect(d.editLayer({ id: 1, action: 'move', to: 4 })).toBe(true)
  expect(order()).toEqual([0, 2, 3, 4, 1, 5])
  expect(d.editLayer({ id: 1, action: 'move', to: 4 })).toBe(false)
  d.loadDocument(d.getDocument())
  expect(d.stack.marks.get(1)).toHaveLength(1)
  d.undo()
  expect(order()).toEqual([0, 1, 2, 3, 4, 5])
  d.redo()
  expect(order()).toEqual([0, 2, 3, 4, 1, 5])
})

test('undoing the first layer edit produces a reloadable single-layer history', () => {
  const d = create()
  d.loadDocument({ version: 6, ...surface, activeLayer: 2, operations: [
    { type: 'stroke', ...pen, layer: 1, samples: [[.5, .5, .5]] },
    { type: 'clear', layer: 1 },
    { type: 'fill', layer: 1, color: '#112233', opacity: 90, runs: [0, 8, 255] },
    { type: 'layer', id: 1, action: 'add' },
  ] })
  for (const version of [4, 1, 1]) {
    expect(d.undo()).toBe(true)
    const saved = d.getDocument()
    expect(saved.version).toBe(version)
    d.loadDocument(saved)
    expect(d.getDocument()).toEqual(saved)
  }
})

test('invalid layer histories fail atomically and live layers are bounded', () => {
  const d = create()
  const add = { type: 'layer', id: 1, action: 'add' } as const
  const base: SketchDocument = { version: 6, ...surface, activeLayer: 2, operations: [add] }
  d.loadDocument(base)
  for (const bad of [
    { version: 5 }, { activeLayer: 3 }, { operations: [] },
    { operations: [add, { type: 'clear', layer: 77 }] },
    ...[-1, .5, 2, '1'].map(to => ({ operations: [add, { ...add, action: 'move', to }] })),
    { operations: [add, { ...add, action: 'set', key: 'opacity', value: -1 }] },
    { operations: [add, { ...add, action: 'set', key: 'name', value: ' ' }] },
    { operations: [add, { ...add, action: 'set', key: 'locked', value: true }, { type: 'clear' }] },
    { operations: Array(maxLayers).fill(add) },
  ]) {
    expect(() => d.loadDocument({ ...base, ...bad })).toThrow()
    expect(d.getDocument()).toEqual(base)
  }
})
