import type { LayerChange } from '../contract.js'
import type { PackedOperation, Paint } from './model.js'

export interface Layer {
  id: number
  /** A fixed white background. It has no editable pixels. */
  paper?: true
  name: string
  visible: boolean
  locked: boolean
  alphaLock: boolean
  opacity: number
}

export const maxLayers = 32
type Edit<T> = T extends LayerChange ? Omit<T, 'type'> : never
export type LayerEdit = Edit<LayerChange> | { id: number; action: 'select' }

function blank(id: number): Layer {
  return { id, name: 'Layer ' + id, visible: true, locked: false, alphaLock: false, opacity: 100 }
}

export function readLayer({ id, action, key, value, to }: Record<string, unknown>): LayerChange {
  if (typeof id === 'number' && Number.isSafeInteger(id)) {
    if (action === 'add' || action === 'remove' || action === 'up' || action === 'down') return { type: 'layer', id, action }
    if (action === 'move' && typeof to === 'number' && Number.isInteger(to)) return { type: 'layer', id, action, to }
    if (action === 'set') {
      if (key === 'name' && typeof value === 'string' && value.trim() && value.length <= 64) return { type: 'layer', id, action, key, value }
      if (key === 'opacity' && typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100) return { type: 'layer', id, action, key, value }
      if ((key === 'locked' || key === 'visible' || key === 'alphaLock') && typeof value === 'boolean') return { type: 'layer', id, action, key, value }
    }
  }
  throw new TypeError('Invalid Sketchlet layer change')
}

// Metadata and per-layer paint lists are derived from one chronological undo log.
// A new id is allocated in insertion order and never reused after deletion.
export class LayerStack {
  readonly layers = [blank(1)]
  readonly marks = new Map<number, Paint[]>([[1, []]])
  active = 1
  #edited = false
  #next = 2

  constructor(readonly startsWithPaper = true) {
    if (startsWithPaper) {
      this.layers.unshift({ ...blank(0), name: 'Paper', paper: true })
      this.marks.set(0, [])
    }
  }

  get edited() { return this.#edited || this.active === 0 }
  get paperOpacity() {
    const bottom = this.layers[0]
    return bottom.paper && bottom.visible ? bottom.opacity : 0
  }
  get current() { return this.layers.find(layer => layer.id === this.active)! }
  get empty() { return !this.layers.some(layer => layer.visible && layer.opacity && this.marks.get(layer.id)!.length) }
  get writable() { return !this.current.paper && !this.current.locked && this.current.visible }
  get hasInk() { return !!this.marks.get(this.active)!.length }

  apply(op: PackedOperation): boolean {
    if (op.type !== 'layer') {
      const id = op.layer ?? 1
      const layer = this.layers.find(item => item.id === id)
      if (!layer || layer.paper || layer.locked || !layer.visible) return false
      const items = this.marks.get(id)!
      this.active = id
      if (op.type === 'region') {
        if (!items.length || (layer.alphaLock && op.action !== 'copy')) return false
        if (op.action === 'copy' || op.action === 'cut') {
          if (!this.apply({ type: 'layer', id, action: 'add' })) return false
          // Share immutable paint records up to this point. Subsequent edits
          // to either list cannot affect the other, even after a source clear.
          this.current.name = (layer.name.slice(0, 59) + ' Copy')
          this.marks.set(this.active, [...items, { ...op, action: 'copy' }])
          if (op.action === 'cut') items.push(op)
        } else items.push(op)
      } else if (op.type === 'clear') {
        if (layer.alphaLock) return false
        items.length = 0
      } else {
        if (layer.alphaLock) {
          if (erases(op)) return false
          op.alphaLock = true
        }
        if (items.length || !erases(op)) items.push(op)
      }
      return true
    }
    const index = this.layers.findIndex(layer => layer.id === op.id)
    const layer = this.layers[index]
    if (!layer) return false
    let next = layer.id
    switch (op.action) {
      case 'add': {
        if (this.layers.length >= maxLayers) return false
        next = this.#next++
        this.layers.splice(index + 1, 0, blank(next))
        this.marks.set(next, [])
        break
      }
      case 'remove':
        if (layer.locked || this.layers.length === 1 || (!layer.paper && this.layers[0].paper && this.layers.length === 2)) return false
        this.layers.splice(index, 1)
        this.marks.delete(op.id)
        next = this.layers[Math.max(this.layers[0].paper ? 1 : 0, index - 1)].id
        break
      case 'up':
      case 'move':
      case 'down': {
        const to = op.action === 'move' ? op.to : index + (op.action === 'up' ? 1 : -1)
        if (layer.paper || to === index || !this.layers[to] || this.layers[to].paper) return false
        this.layers.splice(index, 1)
        this.layers.splice(to, 0, layer)
        break
      }
      case 'set':
        if ((layer.paper && op.key === 'alphaLock') || layer[op.key] === op.value) return false
        Object.assign(layer, { [op.key]: op.value })
        if (op.key === 'visible') next = this.active
        break
    }
    this.#edited = true
    this.active = next
    return true
  }
}

export function erases(op: Paint) {
  return op.type === 'stroke' && (op.tool === 'eraser' || op.brush?.detail?.blend === 'destination-out')
}
