import { maxOperations, maxSamples, surface } from '../contract.js'
import type { BrushMotion, ExportOptions, Sample, SketchDocument } from '../contract.js'
import { correctStroke, usesMotion, writeLiveMotion } from './detail.js'
import { readExportOptions, renderPng } from './export.js'
import { hasAdvancedStroke, hexColor, readBrush, readDocument, snapshot, supportsPressure, TipBudget, TipTable, variesPressure, writeLiveSample } from './model.js'
import type { Brush, PackedFill, PackedOperation, PackedStroke } from './model.js'
import { Compositor } from './compositor.js'
import { LayerStack, readLayer, type LayerEdit } from './layers.js'
import { Renderer, resizeCanvas } from './render.js'

export class Drawing {
  readonly #renderer?: Compositor
  #stack = new LayerStack()
  readonly #redoStack: PackedOperation[] = []
  #operations: PackedOperation[] = []
  #sampleCount = 0
  #brushCount = 0
  #fillCount = 0
  #areaCount = 0
  #advancedCount = 0
  #tips = new TipBudget()
  #active?: PackedStroke
  #minPressure = 0
  #maxPressure = 0

  constructor(private readonly canvas: HTMLCanvasElement, thumbnails = false) {
    const context = canvas.getContext('2d')
    if (context) this.#renderer = new Compositor(context, thumbnails)
  }

  get empty(): boolean {
    return this.#stack.empty && this.#active?.tool !== 'pen'
  }

  get stack() { return this.#stack }
  preview(id: number) { return this.#renderer?.preview(id) ?? '' }
  previewOpacity(value?: number) {
    if (!this.#active) this.#renderer?.previewOpacity(this.#stack, value)
  }

  editLayer(edit: LayerEdit) {
    if (this.#active || !this.#stack.marks.has(edit.id)) return false
    if (edit.action === 'select') {
      if (this.#stack.active === edit.id) return false
      this.#stack.active = edit.id
    } else {
      if (this.#operations.length >= maxOperations) return false
      const operation = readLayer(edit)
      if (!this.#stack.apply(operation)) return false
      this.#redoStack.length = 0
      this.#operations.push(operation)
    }
    this.#renderer?.replay(this.#stack)
    return true
  }

  #target() {
    return {
      ...(this.#stack.active !== 1 && { layer: this.#stack.active }),
      ...(this.#stack.current.alphaLock && { alphaLock: true as const }),
    }
  }

  get version(): SketchDocument['version'] {
    if (this.#stack.edited) return 6
    if (this.#advancedCount || (this.#active && hasAdvancedStroke(this.#active))) return 5
    if (this.#areaCount) return 4
    if (this.#fillCount) return 3
    return this.#brushCount || this.#active?.brush ? 2 : 1
  }

  get canUndo(): boolean {
    return this.#operations.length > 0 || this.#active !== undefined
  }

  get canRedo(): boolean {
    return this.#redoStack.length > 0
  }

  get canClear(): boolean {
    return this.#stack.writable && !this.#stack.current.alphaLock && (this.#stack.hasInk || this.#active?.tool === 'pen')
      && this.#operations.length + Number(!!this.#active) < maxOperations
  }

  get full(): boolean {
    return !this.#active && (this.#operations.length >= maxOperations || this.#sampleCount >= maxSamples)
  }

  resize(width: number, height: number): void {
    if (width === this.canvas.width && height === this.canvas.height) return
    resizeCanvas(this.canvas, width, height)
    this.#renderer?.replay(this.#stack, this.#active, true, true)
  }

  begin(brush: Brush, sample: Sample, motion?: BrushMotion): boolean {
    const erasing = brush.tool === 'eraser' || brush.brush?.detail?.blend === 'destination-out'
    if (this.#active || this.full || !this.#stack.writable
      || (erasing && (!this.#stack.hasInk || this.#stack.current.alphaLock))
      || (this.#stack.current.alphaLock && !this.#stack.hasInk)) {
      return false
    }

    const settings = readBrush(brush.tool, brush.size, brush.color, brush.brush)
    if (!settings || !this.#tips.addBrush(settings.brush)) return false
    const samples = new Float32Array(Math.min(16, maxSamples - this.#sampleCount) * 3)
    writeLiveSample(samples, 0, sample)
    this.#minPressure = this.#maxPressure = samples[2]
    const stroke: PackedStroke = { type: 'stroke', ...this.#target(), ...settings, samples, used: 3, pressureSensitive: false }
    if (usesMotion(stroke.brush?.detail)) {
      stroke.motion = new Float32Array(samples.length)
      writeLiveMotion(stroke.motion, 0, motion)
    }
    if (stroke.brush && stroke.brush.seed === undefined && hasAdvancedStroke(stroke)) {
      stroke.brush.seed = Math.floor(Math.random() * 2 ** 32)
    }
    this.#redoStack.length = 0
    this.#active = stroke
    this.#renderer?.brush.start(stroke)
    this.#renderer?.present()
    return true
  }

  // Commit the entire figure or none of it. Preview geometry lives outside
  // the document, so pointer motion never fills the undo stack.
  figure(points: Sample[], color: string, size: number, opacity: number, fill: boolean): boolean {
    if (!this.#stack.writable || (this.#stack.current.alphaLock && !this.#stack.hasInk) ||
      this.#active || this.full || this.#sampleCount + points.length > maxSamples || points.length < (fill ? 3 : 2)) return false
    const settings = readBrush('pen', size, color, {
      opacity, flow: 100, hardness: 100, roundness: 100, spacing: 10, angle: 0, pressure: false,
    })
    if (!settings) return false
    const samples = new Float32Array(points.length * 3)
    points.forEach((point, i) => writeLiveSample(samples, i * 3, point))
    const stroke: PackedStroke = {
      type: 'stroke', ...this.#target(), ...settings, samples, used: samples.length, pressureSensitive: false,
      ...(fill && { fill: true }),
    }
    this.#renderer?.brush.complete(stroke)
    this.#renderer?.present(true)
    this.#redoStack.length = 0
    this.#record(stroke)
    return true
  }

  // Always sample the same intrinsic grid, independent of the viewport and DPR.
  pixels(): Uint8ClampedArray {
    const sheet = this.canvas.ownerDocument.createElement('canvas')
    const { width, height } = surface
    try {
      resizeCanvas(sheet, width, height)
      const context = sheet.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('Could not read the drawing for fill')
      new Renderer(context).replay(this.#stack.marks.get(this.#stack.active)!)
      return context.getImageData(0, 0, width, height).data
    } finally {
      resizeCanvas(sheet, 0, 0)
    }
  }

  area(mask: Uint8Array, color: string, opacity: number): boolean {
    if (!this.#stack.writable || (this.#stack.current.alphaLock && !this.#stack.hasInk) ||
      this.#active || this.full || !hexColor(color) || !(opacity >= 1 && opacity <= 100)
      || mask.length !== surface.width * surface.height) return false
    const runs: number[] = []
    const limit = (maxSamples - this.#sampleCount) * 3
    for (let i = 0; i < mask.length;) {
      const start = i, alpha = mask[i++]
      if (!alpha) continue
      if (runs.length >= limit) return false
      while (i % surface.width && mask[i] === alpha) i++
      runs.push(start, i - start, alpha)
    }
    if (!runs.length) return false
    const area: PackedFill = { type: 'fill', ...this.#target(), color, opacity, runs: new Uint32Array(runs) }
    this.#renderer?.brush.area(area)
    this.#renderer?.present(true)
    this.#redoStack.length = 0
    this.#record(area)
    return true
  }

  append(sample: Sample, motion?: BrushMotion): boolean {
    const stroke = this.#active
    if (!stroke) return false
    const offset = stroke.used
    const nextLength = offset + 3
    const limit = (maxSamples - this.#sampleCount) * 3
    if (nextLength > limit) return false
    if (nextLength > stroke.samples.length) {
      const expanded = new Float32Array(Math.min(limit, stroke.samples.length * 2))
      expanded.set(stroke.samples)
      stroke.samples = expanded
      if (stroke.motion) {
        const expandedMotion = new Float32Array(expanded.length)
        expandedMotion.set(stroke.motion)
        stroke.motion = expandedMotion
      }
    }
    writeLiveSample(stroke.samples, offset, sample)
    if (stroke.motion) writeLiveMotion(stroke.motion, offset, motion)
    stroke.used = nextLength

    if (supportsPressure(stroke) && !stroke.pressureSensitive) {
      const pressure = stroke.samples[offset + 2]
      this.#minPressure = Math.min(this.#minPressure, pressure)
      this.#maxPressure = Math.max(this.#maxPressure, pressure)
      if (variesPressure(this.#minPressure, this.#maxPressure)) {
        stroke.pressureSensitive = true
        // Earlier marks now have different widths. Apply the transition once per stroke.
        this.#renderer?.replay(this.#stack, stroke, false, true)
        return true
      }
    }

    this.#renderer?.brush.extend(stroke)
    this.#renderer?.present()
    return true
  }

  finish(): boolean {
    const stroke = this.#active
    if (!stroke) return false
    if (stroke.samples.length !== stroke.used) stroke.samples = stroke.samples.slice(0, stroke.used)
    if (stroke.motion && stroke.motion.length !== stroke.used) stroke.motion = stroke.motion.slice(0, stroke.used)
    const detail = stroke.brush?.detail
    if (detail?.postCorrection) correctStroke(stroke.samples, detail.postCorrection)
    this.#record(stroke)
    this.#active = undefined
    if (detail?.taperStart || detail?.taperEnd || detail?.postCorrection) this.#renderer?.replay(this.#stack)
    else {
      this.#renderer?.brush.finish()
      this.#renderer?.present(true)
    }
    return true
  }

  undo(): boolean {
    this.finish()
    const removed = this.#operations.pop()
    if (!removed) return false

    this.#count(removed, -1)
    if (removed.type === 'stroke') this.#tips.deleteBrush(removed.brush)
    this.#redoStack.push(removed)
    const stack = new LayerStack()
    for (const operation of this.#operations) stack.apply(operation)
    const focus = removed.type === 'layer' ? removed.id : removed.layer ?? 1
    if (stack.marks.has(focus)) stack.active = focus
    this.#stack = stack
    this.#renderer?.replay(this.#stack)
    return true
  }

  redo(): boolean {
    const operation = this.#redoStack.at(-1)
    if (!operation || (operation.type === 'stroke' && !this.#tips.addBrush(operation.brush))) return false

    // Redo restores a suffix of the same bounded history. New edits discard it.
    this.#redoStack.pop()
    this.#record(operation)
    this.#renderer?.replay(this.#stack)
    return true
  }

  clear(): boolean {
    this.finish()
    if (!this.canClear) return false
    this.#redoStack.length = 0
    this.#record({ type: 'clear', ...this.#target() })
    this.#renderer?.replay(this.#stack)
    return true
  }

  #record(operation: PackedOperation): void {
    this.#stack.apply(operation)
    this.#operations.push(operation)
    this.#count(operation, 1)
  }

  #count(operation: PackedOperation, change: 1 | -1): void {
    if (operation.type === 'fill') {
      this.#sampleCount += change * operation.runs.length / 3
      this.#areaCount += change
      return
    }
    if (operation.type === 'stroke') {
      this.#sampleCount += change * operation.used / 3
      if (operation.brush) this.#brushCount += change
      if (operation.fill) this.#fillCount += change
      if (hasAdvancedStroke(operation)) this.#advancedCount += change
    }
  }

  getDocument(): SketchDocument {
    const table = new TipTable()
    const operations = this.#operations.map(operation => snapshot(operation, table))
    if (this.#active) operations.push(snapshot(this.#active, table))
    return { version: this.version, ...surface, operations, ...(this.#stack.edited && { activeLayer: this.#stack.active }), ...(table.tips.length && { tips: table.tips }) }
  }

  loadDocument(value: unknown): void {
    const { operations, sampleCount, stack, brushCount, fillCount, areaCount, advancedCount, tips } = readDocument(value)
    this.#redoStack.length = 0
    this.#operations = operations
    this.#sampleCount = sampleCount
    this.#stack = stack
    this.#brushCount = brushCount
    this.#fillCount = fillCount
    this.#areaCount = areaCount
    this.#advancedCount = advancedCount
    this.#tips = tips
    this.#active = undefined
    this.#renderer?.replay(stack)
  }

  async exportPng(options: ExportOptions = {}): Promise<Blob> {
    const output = readExportOptions(options)
    return renderPng(this.canvas.ownerDocument, this.#stack, this.#active, output)
  }
}
